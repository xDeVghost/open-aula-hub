pub const AUTOSTART_VALUE_NAME: &str = "AulaHero68HE";

pub fn format_autostart_command(exe_path: &str) -> String {
    format!("\"{exe_path}\" --minimized")
}

#[cfg(windows)]
pub fn is_autostart_enabled() -> bool {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    };

    let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let value_name: Vec<u16> = AUTOSTART_VALUE_NAME
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return false;
        }
        let mut data_len: u32 = 0;
        let status = RegQueryValueExW(
            hkey,
            value_name.as_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut data_len,
        );
        RegCloseKey(hkey);
        status == 0 && data_len > 0
    }
}

#[cfg(windows)]
pub fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_SET_VALUE, REG_SZ,
    };

    let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let value_name: Vec<u16> = AUTOSTART_VALUE_NAME
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        let open_rc = RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut hkey);
        if open_rc != 0 {
            return Err(format!("Не удалось открыть ветку автозапуска Windows (код {open_rc})"));
        }

        let res = if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("Не удалось определить путь к приложению: {e}"))?;
            let cmd = format_autostart_command(&exe.to_string_lossy());
            let wide: Vec<u16> = cmd.encode_utf16().chain(std::iter::once(0)).collect();
            let byte_len = (wide.len() * std::mem::size_of::<u16>()) as u32;
            let rc = RegSetValueExW(
                hkey,
                value_name.as_ptr(),
                0,
                REG_SZ,
                wide.as_ptr() as *const u8,
                byte_len,
            );
            if rc != 0 {
                Err(format!("Не удалось включить автозапуск Windows (код {rc})"))
            } else {
                Ok(true)
            }
        } else {
            let rc = RegDeleteValueW(hkey, value_name.as_ptr());
            // ERROR_FILE_NOT_FOUND (2) is fine when removing a non-existent entry
            if rc != 0 && rc != 2 {
                Err(format!("Не удалось отключить автозапуск Windows (код {rc})"))
            } else {
                Ok(false)
            }
        };

        RegCloseKey(hkey);
        res
    }
}

#[cfg(not(windows))]
pub fn is_autostart_enabled() -> bool {
    false
}

#[cfg(not(windows))]
pub fn set_autostart_enabled(_enabled: bool) -> Result<bool, String> {
    Err("Автозапуск поддерживается только в Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn autostart_command_quotes_path_and_adds_minimized_flag() {
        assert_eq!(
            format_autostart_command(r"C:\Program Files\Aula Hero 68\aula-hero68-hub.exe"),
            "\"C:\\Program Files\\Aula Hero 68\\aula-hero68-hub.exe\" --minimized"
        );
    }
}
