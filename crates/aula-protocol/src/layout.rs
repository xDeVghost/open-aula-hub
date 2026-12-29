use serde::Serialize;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct KeyDef {
    pub pos: u16,
    pub row: u8,
    pub col: u8,
    /// Relative X in `ARM32_HID_68` layout space (width units ~ 15u total)
    pub x: f32,
    /// Relative Y in row units (0..5)
    pub y: f32,
    /// Width in keycap units (1u = standard key)
    pub w: f32,
    /// Height in keycap units
    pub h: f32,
    pub label: &'static str,
    pub default_win: u32,
    pub default_fn1: u32,
    pub default_fn2: u32,
}

/// Exact 68-key `ARM32_HID_68` physical layout for AULA HERO 68 HE verified from `hero.aulastar.com`.
pub const ARM32_HID_68_LAYOUT: &[KeyDef] = &[
    // Row 0 (15 keys)
    KeyDef { pos: 1,  row: 0, col: 0,  x: 0.0,  y: 0.0, w: 1.0,  h: 1.0, label: "Esc",       default_win: 0x00000029, default_fn1: 0x00000029, default_fn2: 0x00000029 },
    KeyDef { pos: 15, row: 0, col: 1,  x: 1.0,  y: 0.0, w: 1.0,  h: 1.0, label: "1",         default_win: 0x0000001e, default_fn1: 0x0000003a, default_fn2: 0x02000194 },
    KeyDef { pos: 16, row: 0, col: 2,  x: 2.0,  y: 0.0, w: 1.0,  h: 1.0, label: "2",         default_win: 0x0000001f, default_fn1: 0x0000003b, default_fn2: 0x02000223 },
    KeyDef { pos: 17, row: 0, col: 3,  x: 3.0,  y: 0.0, w: 1.0,  h: 1.0, label: "3",         default_win: 0x00000020, default_fn1: 0x0000003c, default_fn2: 0x0200018a },
    KeyDef { pos: 18, row: 0, col: 4,  x: 4.0,  y: 0.0, w: 1.0,  h: 1.0, label: "4",         default_win: 0x00000021, default_fn1: 0x0000003d, default_fn2: 0x02000183 },
    KeyDef { pos: 19, row: 0, col: 5,  x: 5.0,  y: 0.0, w: 1.0,  h: 1.0, label: "5",         default_win: 0x00000022, default_fn1: 0x0000003e, default_fn2: 0x020000b6 },
    KeyDef { pos: 20, row: 0, col: 6,  x: 6.0,  y: 0.0, w: 1.0,  h: 1.0, label: "6",         default_win: 0x00000023, default_fn1: 0x0000003f, default_fn2: 0x020000b5 },
    KeyDef { pos: 21, row: 0, col: 7,  x: 7.0,  y: 0.0, w: 1.0,  h: 1.0, label: "7",         default_win: 0x00000024, default_fn1: 0x00000040, default_fn2: 0x020000cd },
    KeyDef { pos: 22, row: 0, col: 8,  x: 8.0,  y: 0.0, w: 1.0,  h: 1.0, label: "8",         default_win: 0x00000025, default_fn1: 0x00000041, default_fn2: 0x020000b7 },
    KeyDef { pos: 23, row: 0, col: 9,  x: 9.0,  y: 0.0, w: 1.0,  h: 1.0, label: "9",         default_win: 0x00000026, default_fn1: 0x00000042, default_fn2: 0x020000e9 },
    KeyDef { pos: 24, row: 0, col: 10, x: 10.0, y: 0.0, w: 1.0,  h: 1.0, label: "0",         default_win: 0x00000027, default_fn1: 0x00000043, default_fn2: 0x020000ea },
    KeyDef { pos: 25, row: 0, col: 11, x: 11.0, y: 0.0, w: 1.0,  h: 1.0, label: "- _",       default_win: 0x0000002d, default_fn1: 0x00000044, default_fn2: 0x020000e2 },
    KeyDef { pos: 26, row: 0, col: 12, x: 12.0, y: 0.0, w: 1.0,  h: 1.0, label: "= +",       default_win: 0x0000002e, default_fn1: 0x00000045, default_fn2: 0x02000192 },
    KeyDef { pos: 27, row: 0, col: 13, x: 13.0, y: 0.0, w: 2.0,  h: 1.0, label: "Backspace", default_win: 0x0000002a, default_fn1: 0x0000002a, default_fn2: 0x0000002a },
    KeyDef { pos: 98, row: 0, col: 14, x: 15.0, y: 0.0, w: 1.0,  h: 1.0, label: "Ins",       default_win: 0x00000049, default_fn1: 0x00000049, default_fn2: 0x00000049 },

    // Row 1 (15 keys)
    KeyDef { pos: 28, row: 1, col: 0,  x: 0.0,  y: 1.0, w: 1.5,  h: 1.0, label: "Tab",       default_win: 0x0000002b, default_fn1: 0x0000002b, default_fn2: 0x0000002b },
    KeyDef { pos: 29, row: 1, col: 1,  x: 1.5,  y: 1.0, w: 1.0,  h: 1.0, label: "Q",         default_win: 0x00000014, default_fn1: 0x00000014, default_fn2: 0x00000014 },
    KeyDef { pos: 30, row: 1, col: 2,  x: 2.5,  y: 1.0, w: 1.0,  h: 1.0, label: "W",         default_win: 0x0000001a, default_fn1: 0x0000001a, default_fn2: 0x0000001a },
    KeyDef { pos: 31, row: 1, col: 3,  x: 3.5,  y: 1.0, w: 1.0,  h: 1.0, label: "E",         default_win: 0x00000008, default_fn1: 0x00000008, default_fn2: 0x00000008 },
    KeyDef { pos: 32, row: 1, col: 4,  x: 4.5,  y: 1.0, w: 1.0,  h: 1.0, label: "R",         default_win: 0x00000015, default_fn1: 0x00000015, default_fn2: 0x00000015 },
    KeyDef { pos: 33, row: 1, col: 5,  x: 5.5,  y: 1.0, w: 1.0,  h: 1.0, label: "T",         default_win: 0x00000017, default_fn1: 0x00000017, default_fn2: 0x00000017 },
    KeyDef { pos: 34, row: 1, col: 6,  x: 6.5,  y: 1.0, w: 1.0,  h: 1.0, label: "Y",         default_win: 0x0000001c, default_fn1: 0x0000001c, default_fn2: 0x0000001c },
    KeyDef { pos: 35, row: 1, col: 7,  x: 7.5,  y: 1.0, w: 1.0,  h: 1.0, label: "U",         default_win: 0x00000018, default_fn1: 0x00000018, default_fn2: 0x00000018 },
    KeyDef { pos: 36, row: 1, col: 8,  x: 8.5,  y: 1.0, w: 1.0,  h: 1.0, label: "I",         default_win: 0x0000000c, default_fn1: 0x0000000c, default_fn2: 0x0000000c },
    KeyDef { pos: 37, row: 1, col: 9,  x: 9.5,  y: 1.0, w: 1.0,  h: 1.0, label: "O",         default_win: 0x00000012, default_fn1: 0x00000012, default_fn2: 0x00000012 },
    KeyDef { pos: 38, row: 1, col: 10, x: 10.5, y: 1.0, w: 1.0,  h: 1.0, label: "P",         default_win: 0x00000013, default_fn1: 0x00000047, default_fn2: 0x00000013 },
    KeyDef { pos: 39, row: 1, col: 11, x: 11.5, y: 1.0, w: 1.0,  h: 1.0, label: "[ {",       default_win: 0x0000002f, default_fn1: 0x0000004a, default_fn2: 0x0000002f },
    KeyDef { pos: 40, row: 1, col: 12, x: 12.5, y: 1.0, w: 1.0,  h: 1.0, label: "] }",       default_win: 0x00000030, default_fn1: 0x0000004d, default_fn2: 0x00000030 },
    KeyDef { pos: 41, row: 1, col: 13, x: 13.5, y: 1.0, w: 1.5,  h: 1.0, label: "\\ |",      default_win: 0x00000031, default_fn1: 0x00000031, default_fn2: 0x00000031 },
    KeyDef { pos: 99, row: 1, col: 14, x: 15.0, y: 1.0, w: 1.0,  h: 1.0, label: "Del",       default_win: 0x0000004c, default_fn1: 0x0000004c, default_fn2: 0x0000004c },

    // Row 2 (14 keys)
    KeyDef { pos: 42,  row: 2, col: 0,  x: 0.0,  y: 2.0, w: 1.75, h: 1.0, label: "Caps",     default_win: 0x00000039, default_fn1: 0x00000039, default_fn2: 0x00000039 },
    KeyDef { pos: 43,  row: 2, col: 1,  x: 1.75, y: 2.0, w: 1.0,  h: 1.0, label: "A",        default_win: 0x00000004, default_fn1: 0x0700000e, default_fn2: 0x00000004 },
    KeyDef { pos: 44,  row: 2, col: 2,  x: 2.75, y: 2.0, w: 1.0,  h: 1.0, label: "S",        default_win: 0x00000016, default_fn1: 0x0700000f, default_fn2: 0x00000016 },
    KeyDef { pos: 45,  row: 2, col: 3,  x: 3.75, y: 2.0, w: 1.0,  h: 1.0, label: "D",        default_win: 0x00000007, default_fn1: 0x00000007, default_fn2: 0x00000007 },
    KeyDef { pos: 46,  row: 2, col: 4,  x: 4.75, y: 2.0, w: 1.0,  h: 1.0, label: "F",        default_win: 0x00000009, default_fn1: 0x00000009, default_fn2: 0x00000009 },
    KeyDef { pos: 47,  row: 2, col: 5,  x: 5.75, y: 2.0, w: 1.0,  h: 1.0, label: "G",        default_win: 0x0000000a, default_fn1: 0x0000000a, default_fn2: 0x0000000a },
    KeyDef { pos: 48,  row: 2, col: 6,  x: 6.75, y: 2.0, w: 1.0,  h: 1.0, label: "H",        default_win: 0x0000000b, default_fn1: 0x0000000b, default_fn2: 0x0000000b },
    KeyDef { pos: 49,  row: 2, col: 7,  x: 7.75, y: 2.0, w: 1.0,  h: 1.0, label: "J",        default_win: 0x0000000d, default_fn1: 0x0000000d, default_fn2: 0x0000000d },
    KeyDef { pos: 50,  row: 2, col: 8,  x: 8.75, y: 2.0, w: 1.0,  h: 1.0, label: "K",        default_win: 0x0000000e, default_fn1: 0x0000000e, default_fn2: 0x0000000e },
    KeyDef { pos: 51,  row: 2, col: 9,  x: 9.75, y: 2.0, w: 1.0,  h: 1.0, label: "L",        default_win: 0x0000000f, default_fn1: 0x0000000f, default_fn2: 0x0000000f },
    KeyDef { pos: 52,  row: 2, col: 10, x: 10.75,y: 2.0, w: 1.0,  h: 1.0, label: "; :",      default_win: 0x00000033, default_fn1: 0x00000046, default_fn2: 0x00000033 },
    KeyDef { pos: 53,  row: 2, col: 11, x: 11.75,y: 2.0, w: 1.0,  h: 1.0, label: "' \"",     default_win: 0x00000034, default_fn1: 0x00000048, default_fn2: 0x00000034 },
    KeyDef { pos: 54,  row: 2, col: 12, x: 12.75,y: 2.0, w: 2.25, h: 1.0, label: "Enter",    default_win: 0x00000028, default_fn1: 0x00000028, default_fn2: 0x00000028 },
    KeyDef { pos: 102, row: 2, col: 13, x: 15.0, y: 2.0, w: 1.0,  h: 1.0, label: "PgUp",     default_win: 0x0000004b, default_fn1: 0x0000004b, default_fn2: 0x0000004b },

    // Row 3 (14 keys)
    KeyDef { pos: 55,  row: 3, col: 0,  x: 0.0,  y: 3.0, w: 2.25, h: 1.0, label: "LShift",   default_win: 0x00020000, default_fn1: 0x00020000, default_fn2: 0x00020000 },
    KeyDef { pos: 56,  row: 3, col: 1,  x: 2.25, y: 3.0, w: 1.0,  h: 1.0, label: "Z",        default_win: 0x0000001d, default_fn1: 0x0000001d, default_fn2: 0x0000001d },
    KeyDef { pos: 57,  row: 3, col: 2,  x: 3.25, y: 3.0, w: 1.0,  h: 1.0, label: "X",        default_win: 0x0000001b, default_fn1: 0x0000001b, default_fn2: 0x0000001b },
    KeyDef { pos: 58,  row: 3, col: 3,  x: 4.25, y: 3.0, w: 1.0,  h: 1.0, label: "C",        default_win: 0x00000006, default_fn1: 0x00000006, default_fn2: 0x00000006 },
    KeyDef { pos: 59,  row: 3, col: 4,  x: 5.25, y: 3.0, w: 1.0,  h: 1.0, label: "V",        default_win: 0x00000019, default_fn1: 0x00000019, default_fn2: 0x00000019 },
    KeyDef { pos: 60,  row: 3, col: 5,  x: 6.25, y: 3.0, w: 1.0,  h: 1.0, label: "B",        default_win: 0x00000005, default_fn1: 0x00000005, default_fn2: 0x00000005 },
    KeyDef { pos: 61,  row: 3, col: 6,  x: 7.25, y: 3.0, w: 1.0,  h: 1.0, label: "N",        default_win: 0x00000011, default_fn1: 0x00000011, default_fn2: 0x00000011 },
    KeyDef { pos: 62,  row: 3, col: 7,  x: 8.25, y: 3.0, w: 1.0,  h: 1.0, label: "M",        default_win: 0x00000010, default_fn1: 0x00000010, default_fn2: 0x00000010 },
    KeyDef { pos: 63,  row: 3, col: 8,  x: 9.25, y: 3.0, w: 1.0,  h: 1.0, label: ", <",      default_win: 0x00000036, default_fn1: 0x00000036, default_fn2: 0x00000036 },
    KeyDef { pos: 64,  row: 3, col: 9,  x: 10.25,y: 3.0, w: 1.0,  h: 1.0, label: ". >",      default_win: 0x00000037, default_fn1: 0x00000037, default_fn2: 0x00000037 },
    KeyDef { pos: 65,  row: 3, col: 10, x: 11.25,y: 3.0, w: 1.0,  h: 1.0, label: "/ ?",      default_win: 0x00000038, default_fn1: 0x00000038, default_fn2: 0x00000038 },
    KeyDef { pos: 66,  row: 3, col: 11, x: 12.25,y: 3.0, w: 1.75, h: 1.0, label: "RShift",   default_win: 0x00200000, default_fn1: 0x00200000, default_fn2: 0x00200000 },
    KeyDef { pos: 74,  row: 3, col: 12, x: 14.0, y: 3.0, w: 1.0,  h: 1.0, label: "↑",        default_win: 0x00000052, default_fn1: 0x00000052, default_fn2: 0x00000052 },
    KeyDef { pos: 103, row: 3, col: 13, x: 15.0, y: 3.0, w: 1.0,  h: 1.0, label: "PgDn",     default_win: 0x0000004e, default_fn1: 0x0000004e, default_fn2: 0x0000004e },

    // Row 4 (10 keys)
    KeyDef { pos: 67, row: 4, col: 0, x: 0.0,  y: 4.0, w: 1.25, h: 1.0, label: "LCtrl", default_win: 0x00010000, default_fn1: 0x00010000, default_fn2: 0x00010000 },
    KeyDef { pos: 68, row: 4, col: 1, x: 1.25, y: 4.0, w: 1.25, h: 1.0, label: "Win",   default_win: 0x00080000, default_fn1: 0x00080000, default_fn2: 0x00080000 },
    KeyDef { pos: 69, row: 4, col: 2, x: 2.5,  y: 4.0, w: 1.25, h: 1.0, label: "LAlt",  default_win: 0x00040000, default_fn1: 0x00040000, default_fn2: 0x00040000 },
    KeyDef { pos: 70, row: 4, col: 3, x: 3.75, y: 4.0, w: 6.25, h: 1.0, label: "Space", default_win: 0x0000002c, default_fn1: 0x0000002c, default_fn2: 0x0000002c },
    KeyDef { pos: 71, row: 4, col: 4, x: 10.0, y: 4.0, w: 1.0,  h: 1.0, label: "RAlt",  default_win: 0x00400000, default_fn1: 0x00400000, default_fn2: 0x00400000 },
    KeyDef { pos: 72, row: 4, col: 5, x: 11.0, y: 4.0, w: 1.0,  h: 1.0, label: "Fn",    default_win: 0x0d000000, default_fn1: 0x0d000000, default_fn2: 0x0d000000 },
    KeyDef { pos: 73, row: 4, col: 6, x: 12.0, y: 4.0, w: 1.0,  h: 1.0, label: "RCtrl", default_win: 0x00100000, default_fn1: 0x00100000, default_fn2: 0x00100000 },
    KeyDef { pos: 76, row: 4, col: 7, x: 13.0, y: 4.0, w: 1.0,  h: 1.0, label: "←",     default_win: 0x00000050, default_fn1: 0x00000050, default_fn2: 0x00000050 },
    KeyDef { pos: 75, row: 4, col: 8, x: 14.0, y: 4.0, w: 1.0,  h: 1.0, label: "↓",     default_win: 0x00000051, default_fn1: 0x00000051, default_fn2: 0x00000051 },
    KeyDef { pos: 77, row: 4, col: 9, x: 15.0, y: 4.0, w: 1.0,  h: 1.0, label: "→",     default_win: 0x0000004f, default_fn1: 0x0000004f, default_fn2: 0x0000004f },
];

pub const LAYOUT_WIDTH_U: f32 = 16.0;
pub const LAYOUT_HEIGHT_U: f32 = 5.0;

pub fn all_positions() -> Vec<u16> {
    ARM32_HID_68_LAYOUT.iter().map(|k| k.pos).collect()
}

pub fn find_key(pos: u16) -> Option<&'static KeyDef> {
    ARM32_HID_68_LAYOUT.iter().find(|k| k.pos == pos)
}
