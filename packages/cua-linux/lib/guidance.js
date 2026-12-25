import { COMMON_GUIDANCE, PLATFORM_INPUT_NOTES } from '@deepseek-ai/dsh-cua/guidance'

export const PLATFORM_GUIDANCE = 'Linux: accessibility tree operations are available at app and window level. Keyboard input is available at app and window level; pointer input is available at window level. computer-use-linux dispatches pointer and keyboard input through the Linux desktop input routes, so an action can focus its target window and move the system pointer. There is no background input route: useSystemInput does not select a different route on Linux. Unsupported methods are mouseMove, toggleMouse, paste, selectText, and sendKeyEvent. Clicks support the left, right, and middle buttons; click modifiers and holdMs are not supported. Drags support only the left button, cannot hold modifiers, and require a compositor that reports the window desktop position. pressKey composes a shortcut from a key and these modifiers: ctrl or control, alt or option, shift, meta or super, command or cmd. A key is a single US letter or digit, or one of enter, return, escape, tab, backspace, delete, space, home, end, pageup, pagedown, arrowleft, arrowright, arrowup, arrowdown, f1 through f12; a lone plus key is unavailable. typeText sends literal text. scroll moves one axis per direction; a diagonal request is delivered as separate vertical and horizontal scrolls, and each page is five wheel notches. Accessibility actions take no argument. Access children are read from AT-SPI; apps that expose no accessible root still support window screenshots and coordinate input. Window screenshots require compositor window geometry and may raise the target window; a compositor without window bounds reports a screenshot or window-position error instead of inventing coordinates. findApps searches XDG desktop entries and running applications. Application consent is requested by getApp; the shared Computer Use permission page is not mounted on Linux, so configure system input policy through the plugin config.'

const INPUT_NOTES = 'Linux input uses the compositor/desktop input routes described above; the system pointer and keyboard focus may move. click, drag, and pressKey are convenience operations.'

export function linuxGuidance(_kind, systemInput = false) {
  const catalog = COMMON_GUIDANCE
    .replace(PLATFORM_INPUT_NOTES, `${INPUT_NOTES}\n\n`)
  const detail = systemInput
    ? '\n\nOn Linux, passing useSystemInput: true does not change the input route: computer-use-linux always dispatches desktop input.'
    : ''
  return `${PLATFORM_GUIDANCE}${detail}\n\n${catalog}`
}

export const GUIDANCE = linuxGuidance('raw', false)
