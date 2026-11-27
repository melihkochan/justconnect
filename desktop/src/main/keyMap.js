/**
 * Maps Web KeyboardEvent.code values to Windows Virtual-Key (VK) codes & extended flags.
 */

const CODE_TO_VK = {
  // Letters
  KeyA: [0x41, false], KeyB: [0x42, false], KeyC: [0x43, false], KeyD: [0x44, false],
  KeyE: [0x45, false], KeyF: [0x46, false], KeyG: [0x47, false], KeyH: [0x48, false],
  KeyI: [0x49, false], KeyJ: [0x4A, false], KeyK: [0x4B, false], KeyL: [0x4C, false],
  KeyM: [0x4D, false], KeyN: [0x4E, false], KeyO: [0x4F, false], KeyP: [0x50, false],
  KeyQ: [0x51, false], KeyR: [0x52, false], KeyS: [0x53, false], KeyT: [0x54, false],
  KeyU: [0x55, false], KeyV: [0x56, false], KeyW: [0x57, false], KeyX: [0x58, false],
  KeyY: [0x59, false], KeyZ: [0x5A, false],

  // Top-row Digits
  Digit0: [0x30, false], Digit1: [0x31, false], Digit2: [0x32, false], Digit3: [0x33, false],
  Digit4: [0x34, false], Digit5: [0x35, false], Digit6: [0x36, false], Digit7: [0x37, false],
  Digit8: [0x38, false], Digit9: [0x39, false],

  // Function keys
  F1: [0x70, false], F2: [0x71, false], F3: [0x72, false], F4: [0x73, false],
  F5: [0x74, false], F6: [0x75, false], F7: [0x76, false], F8: [0x77, false],
  F9: [0x78, false], F10: [0x79, false], F11: [0x7A, false], F12: [0x7B, false],

  // Control & whitespace
  Backspace: [0x08, false],
  Tab: [0x09, false],
  Enter: [0x0D, false],
  Pause: [0x13, false],
  CapsLock: [0x14, false],
  Escape: [0x1B, false],
  Space: [0x20, false],

  // Navigation (Extended keys!)
  PageUp: [0x21, true],
  PageDown: [0x22, true],
  End: [0x23, true],
  Home: [0x24, true],
  ArrowLeft: [0x25, true],
  ArrowUp: [0x26, true],
  ArrowRight: [0x27, true],
  ArrowDown: [0x28, true],
  PrintScreen: [0x2C, true],
  Insert: [0x2D, true],
  Delete: [0x2E, true],

  // Modifiers
  ShiftLeft: [0xA0, false],
  ShiftRight: [0xA1, true],
  ControlLeft: [0xA2, false],
  ControlRight: [0xA3, true],
  AltLeft: [0xA4, false],
  AltRight: [0xA5, true],
  MetaLeft: [0x5B, true],
  MetaRight: [0x5C, true],
  ContextMenu: [0x5D, true],

  // Locks
  NumLock: [0x90, true],
  ScrollLock: [0x91, false],

  // Numpad
  Numpad0: [0x60, false], Numpad1: [0x61, false], Numpad2: [0x62, false], Numpad3: [0x63, false],
  Numpad4: [0x64, false], Numpad5: [0x65, false], Numpad6: [0x66, false], Numpad7: [0x67, false],
  Numpad8: [0x68, false], Numpad9: [0x69, false],
  NumpadMultiply: [0x6A, false],
  NumpadAdd: [0x6B, false],
  NumpadSubtract: [0x6D, false],
  NumpadDecimal: [0x6E, false],
  NumpadDivide: [0x6F, true],
  NumpadEnter: [0x0D, true],

  // OEM / Punctuation
  Semicolon: [0xBA, false],
  Equal: [0xBB, false],
  Comma: [0xBC, false],
  Minus: [0xBD, false],
  Period: [0xBE, false],
  Slash: [0xBF, false],
  Backquote: [0xC0, false],
  BracketLeft: [0xDB, false],
  Backslash: [0xDC, false],
  BracketRight: [0xDD, false],
  Quote: [0xDE, false],
  IntlBackslash: [0xE2, false],

  // Media
  AudioVolumeMute: [0xAD, true],
  AudioVolumeDown: [0xAE, true],
  AudioVolumeUp: [0xAF, true]
};

function mapCodeToVk(code) {
  const entry = CODE_TO_VK[code];
  if (!entry) return null;
  return { vk: entry[0], ext: entry[1] };
}

module.exports = { mapCodeToVk };
