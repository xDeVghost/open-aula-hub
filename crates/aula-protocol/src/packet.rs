use thiserror::Error;

pub const VID: u16 = 0x372E;
pub const PID: u16 = 0x103E;
pub const USAGE_PAGE: u16 = 0xFF60;
pub const USAGE: u16 = 0x0061;
pub const REPORT_ID: u8 = 0x09;
pub const PAYLOAD_LEN: usize = 63;
pub const REPORT_LEN: usize = 64;
pub const MAX_DATA_LEN: usize = 56;
pub const HERO_68_HE_UUID: u64 = 18_691_697_672_195;

/// Known AULA `kb_by_v3_wired` hardware UUID → display model name mapping
/// extracted from `hero.aulastar.com` (`t1` device table).
pub fn lookup_model_by_uuid(uuid: u64) -> Option<&'static str> {
    match uuid {
        18_691_697_672_195 => Some("AULA HERO 68 HE"),
        18_691_697_672_212 => Some("AULA HERO 68 AIR"),
        18_691_697_672_213 => Some("AULA WIN68HE Ultra"),
        18_691_697_672_207 => Some("AULA HERO 68 MINI"),
        21_990_232_555_521 => Some("AULA HERO 100"),
        18_691_697_672_245 => Some("AULA HERO 84 HE JIS"),
        _ => None,
    }
}

#[derive(Debug, Error)]
pub enum ProtocolError {
    #[error("Invalid report length: expected {REPORT_LEN}, got {0}")]
    InvalidLength(usize),
    #[error("Invalid report ID: expected 0x{REPORT_ID:02X}, got 0x{0:02X}")]
    InvalidReportId(u8),
    #[error("Data payload too large: max {MAX_DATA_LEN} bytes, got {0}")]
    DataTooLarge(usize),
    #[error("Invalid checksum: expected 0x{expected:02X}, got 0x{actual:02X}")]
    InvalidChecksum { expected: u8, actual: u8 },
    #[error("Unexpected response command: expected {expected}, got {actual}")]
    UnexpectedCommand { expected: u8, actual: u8 },
    #[error("Payload too short: need {need} bytes, got {got}")]
    Truncated { need: usize, got: usize },
    #[error("Invalid value for {field}: {value}")]
    InvalidValue { field: &'static str, value: u32 },
    #[error("Invalid UTF-8 string in device response")]
    InvalidUtf8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedReport {
    pub report_id: u8,
    pub cmd: u8,
    pub sub: u8,
    pub subtype: u8,
    pub total: u8,
    pub idx: u8,
    pub len: u8,
    pub data: [u8; MAX_DATA_LEN],
    pub checksum: u8,
}

impl ParsedReport {
    /// Returns the payload slice bounded by `self.len` (clamped to `MAX_DATA_LEN`).
    pub fn payload(&self) -> &[u8] {
        let end = (self.len as usize).min(MAX_DATA_LEN);
        &self.data[..end]
    }
}

/// Computes the `kb_by_v3_wired` checksum over a 64-byte report buffer (report ID + 62 payload bytes).
pub fn compute_checksum(report: &[u8; REPORT_LEN]) -> u8 {
    let sum: u32 = report[..REPORT_LEN - 1].iter().map(|&b| b as u32).sum();
    (255u32.wrapping_sub(sum % 256)) as u8
}

/// Builds a 64-byte HID output report with report ID `0x09` and trailing checksum.
pub fn build_report(cmd: u8, sub: u8, subtype: u8, total: u8, idx: u8, data: &[u8]) -> Result<[u8; REPORT_LEN], ProtocolError> {
    if data.len() > MAX_DATA_LEN {
        return Err(ProtocolError::DataTooLarge(data.len()));
    }
    let mut buf = [0u8; REPORT_LEN];
    buf[0] = REPORT_ID;
    buf[1] = cmd;
    buf[2] = sub;
    buf[3] = subtype;
    buf[4] = total;
    buf[5] = idx;
    buf[6] = data.len() as u8;
    buf[7..7 + data.len()].copy_from_slice(data);
    buf[REPORT_LEN - 1] = compute_checksum(&buf);
    Ok(buf)
}

/// Builds a 64-byte HID output report where `raw_prefix` populates payload bytes `[0..N]`
/// (`report[1..1+N]`). Useful for exact golden frame parity with `hero.aulastar.com`.
pub fn build_report_from_prefix(raw_prefix: &[u8]) -> Result<[u8; REPORT_LEN], ProtocolError> {
    if raw_prefix.len() > PAYLOAD_LEN - 1 {
        return Err(ProtocolError::DataTooLarge(raw_prefix.len()));
    }
    let mut buf = [0u8; REPORT_LEN];
    buf[0] = REPORT_ID;
    buf[1..1 + raw_prefix.len()].copy_from_slice(raw_prefix);
    buf[REPORT_LEN - 1] = compute_checksum(&buf);
    Ok(buf)
}

/// Verifies checksum on a 64-byte report.
pub fn verify_checksum(raw: &[u8; REPORT_LEN]) -> bool {
    raw[REPORT_LEN - 1] == compute_checksum(raw)
}

/// Parses a 64-byte HID input report starting with report ID `0x09`.
/// Note: some firmware responses do not fill a strict trailing checksum on every packet,
/// so `parse_report` checks report length and report ID, and `parse_report_strict` also enforces checksum.
pub fn parse_report(raw: &[u8]) -> Result<ParsedReport, ProtocolError> {
    if raw.len() != REPORT_LEN {
        return Err(ProtocolError::InvalidLength(raw.len()));
    }
    if raw[0] != REPORT_ID {
        return Err(ProtocolError::InvalidReportId(raw[0]));
    }
    let mut data = [0u8; MAX_DATA_LEN];
    data.copy_from_slice(&raw[7..63]);
    Ok(ParsedReport {
        report_id: raw[0],
        cmd: raw[1],
        sub: raw[2],
        subtype: raw[3],
        total: raw[4],
        idx: raw[5],
        len: raw[6],
        data,
        checksum: raw[63],
    })
}

pub fn parse_report_strict(raw: &[u8]) -> Result<ParsedReport, ProtocolError> {
    if raw.len() != REPORT_LEN {
        return Err(ProtocolError::InvalidLength(raw.len()));
    }
    let arr: [u8; REPORT_LEN] = raw.try_into().expect("checked length");
    let expected = compute_checksum(&arr);
    let actual = arr[REPORT_LEN - 1];
    if expected != actual {
        return Err(ProtocolError::InvalidChecksum { expected, actual });
    }
    parse_report(raw)
}

/// Decodes a little-endian bitmask slice into a list of set bit indices.
pub fn decode_bitmask(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    for (byte_idx, &byte) in bytes.iter().enumerate() {
        for bit in 0..8u8 {
            if (byte >> bit) & 1 == 1 {
                out.push((byte_idx as u8) * 8 + bit);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uuid_request_checksum_matches_probe() {
        let report = build_report(0x82, 1, 0, 1, 0, &[]).unwrap();
        let mut r = report;
        r[6] = 6; // golden prefix [130, 1, 0, 1, 0, 6]
        r[63] = compute_checksum(&r);
        let expected_sum: u32 = 9 + 130 + 1 + 0 + 1 + 0 + 6;
        assert_eq!(r[63], (255 - (expected_sum % 256)) as u8);
        assert!(verify_checksum(&r));
    }

    #[test]
    fn parse_valid_roundtrip() {
        let report = build_report(4, 1, 0, 1, 0, &[17, 7, 0, 0, 0, 11, 2]).unwrap();
        let parsed = parse_report_strict(&report).unwrap();
        assert_eq!(parsed.cmd, 4);
        assert_eq!(parsed.sub, 1);
        assert_eq!(parsed.len, 7);
        assert_eq!(parsed.payload(), &[17, 7, 0, 0, 0, 11, 2]);
    }
}
