using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace JustConnect.WinInputHelper
{
    internal static class Program
    {
        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;

        private const uint MOUSEEVENTF_MOVE = 0x0001;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        private const uint MOUSEEVENTF_XDOWN = 0x0080;
        private const uint MOUSEEVENTF_XUP = 0x0100;
        private const uint MOUSEEVENTF_WHEEL = 0x0800;
        private const uint MOUSEEVENTF_HWHEEL = 0x1000;
        private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

        private const uint XBUTTON1 = 0x0001;
        private const uint XBUTTON2 = 0x0002;

        private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;

        private const int SM_XVIRTUALSCREEN = 76;
        private const int SM_YVIRTUALSCREEN = 77;
        private const int SM_CXVIRTUALSCREEN = 78;
        private const int SM_CYVIRTUALSCREEN = 79;

        private const uint MONITORINFOF_PRIMARY = 0x00000001;

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public InputUnion u;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MONITORINFOEX
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szDevice;
        }

        private delegate bool MonitorEnumDelegate(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [DllImport("user32.dll")]
        private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumDelegate lpfnEnum, IntPtr dwData);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFOEX lpmi);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool LockWorkStation();

        private static readonly HashSet<int> PressedKeys = new HashSet<int>();
        private static readonly HashSet<int> PressedButtons = new HashSet<int>();

        private static void EnableDpiAwareness()
        {
            try
            {
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
                SetProcessDpiAwarenessContext(new IntPtr(-4));
            }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }
        }

        private static void PhysicalToVirtualAbsolute(int physX, int physY, out int absX, out int absY)
        {
            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
            int vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
            if (vw <= 1) vw = 1920;
            if (vh <= 1) vh = 1080;

            double nx = ((double)(physX - vx) * 65535.0) / Math.Max(1, vw - 1);
            double ny = ((double)(physY - vy) * 65535.0) / Math.Max(1, vh - 1);

            absX = Math.Max(0, Math.Min(65535, (int)Math.Round(nx)));
            absY = Math.Max(0, Math.Min(65535, (int)Math.Round(ny)));
        }

        private static void MoveMouse(int physX, int physY)
        {
            int absX, absY;
            PhysicalToVirtualAbsolute(physX, physY, out absX, out absY);

            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dx = absX;
            inputs[0].u.mi.dy = absY;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void MouseButton(int button, bool down, bool hasPos, int physX, int physY)
        {
            uint flag = 0;
            uint data = 0;
            switch (button)
            {
                case 0: flag = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP; break;
                case 1: flag = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP; break;
                case 2: flag = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP; break;
                case 3: flag = down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP; data = XBUTTON1; break;
                case 4: flag = down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP; data = XBUTTON2; break;
                default: return;
            }

            if (down) PressedButtons.Add(button);
            else PressedButtons.Remove(button);

            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.mouseData = data;
            inputs[0].u.mi.dwFlags = flag;

            if (hasPos)
            {
                int absX, absY;
                PhysicalToVirtualAbsolute(physX, physY, out absX, out absY);
                inputs[0].u.mi.dx = absX;
                inputs[0].u.mi.dy = absY;
                inputs[0].u.mi.dwFlags |= MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
            }

            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void MouseWheel(int dx, int dy)
        {
            List<INPUT> list = new List<INPUT>(2);
            if (dy != 0)
            {
                INPUT inp = new INPUT();
                inp.type = INPUT_MOUSE;
                inp.u.mi.mouseData = unchecked((uint)dy);
                inp.u.mi.dwFlags = MOUSEEVENTF_WHEEL;
                list.Add(inp);
            }
            if (dx != 0)
            {
                INPUT inp = new INPUT();
                inp.type = INPUT_MOUSE;
                inp.u.mi.mouseData = unchecked((uint)dx);
                inp.u.mi.dwFlags = MOUSEEVENTF_HWHEEL;
                list.Add(inp);
            }
            if (list.Count > 0)
            {
                SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
            }
        }

        private static void SendKey(int vk, bool down, bool extended)
        {
            if (vk <= 0 || vk > 255) return;

            int tracked = (extended ? 0x1000 : 0) | vk;
            if (down) PressedKeys.Add(tracked);
            else PressedKeys.Remove(tracked);

            ushort scan = (ushort)MapVirtualKey((uint)vk, 0);
            uint flags = 0;
            if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
            if (!down) flags |= KEYEVENTF_KEYUP;

            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].u.ki.wVk = (ushort)vk;
            inputs[0].u.ki.wScan = scan;
            inputs[0].u.ki.dwFlags = flags;
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void SendUnicode(ushort codeUnit)
        {
            INPUT[] inputs = new INPUT[2];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].u.ki.wVk = 0;
            inputs[0].u.ki.wScan = codeUnit;
            inputs[0].u.ki.dwFlags = KEYEVENTF_UNICODE;

            inputs[1].type = INPUT_KEYBOARD;
            inputs[1].u.ki.wVk = 0;
            inputs[1].u.ki.wScan = codeUnit;
            inputs[1].u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;

            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void ReleaseAll()
        {
            List<int> keys = new List<int>(PressedKeys);
            foreach (int tracked in keys)
            {
                int vk = tracked & 0xFF;
                bool ext = (tracked & 0x1000) != 0;
                SendKey(vk, false, ext);
            }
            PressedKeys.Clear();

            List<int> buttons = new List<int>(PressedButtons);
            foreach (int btn in buttons)
            {
                MouseButton(btn, false, false, 0, 0);
            }
            PressedButtons.Clear();
        }

        private static string GetDisplaysLine()
        {
            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
            int vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);

            StringBuilder sb = new StringBuilder();
            sb.Append("DISPLAYS ");
            sb.Append(vx).Append(',').Append(vy).Append(',').Append(vw).Append(',').Append(vh);

            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMon, IntPtr hdc, ref RECT rect, IntPtr data)
            {
                MONITORINFOEX mi = new MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
                if (GetMonitorInfo(hMon, ref mi))
                {
                    int w = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    int h = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    int primary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0 ? 1 : 0;
                    string dev = (mi.szDevice ?? "").Replace(";", "").Replace(",", "");
                    sb.Append(';')
                      .Append(mi.rcMonitor.Left).Append(',')
                      .Append(mi.rcMonitor.Top).Append(',')
                      .Append(w).Append(',')
                      .Append(h).Append(',')
                      .Append(primary).Append(',')
                      .Append(dev);
                }
                return true;
            }, IntPtr.Zero);

            return sb.ToString();
        }

        [STAThread]
        public static void Main(string[] args)
        {
            EnableDpiAwareness();
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;
            Console.WriteLine("READY");
            Console.Out.Flush();

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;

                string[] parts = line.Split(' ');
                string cmd = parts[0];

                try
                {
                    if (cmd == "MM" && parts.Length >= 3)
                    {
                        int x, y;
                        if (int.TryParse(parts[1], out x) && int.TryParse(parts[2], out y))
                            MoveMouse(x, y);
                    }
                    else if (cmd == "MD" && parts.Length >= 2)
                    {
                        int btn;
                        if (int.TryParse(parts[1], out btn))
                        {
                            int x = 0, y = 0;
                            bool hasPos = parts.Length >= 4 && int.TryParse(parts[2], out x) && int.TryParse(parts[3], out y);
                            MouseButton(btn, true, hasPos, x, y);
                        }
                    }
                    else if (cmd == "MU" && parts.Length >= 2)
                    {
                        int btn;
                        if (int.TryParse(parts[1], out btn))
                        {
                            int x = 0, y = 0;
                            bool hasPos = parts.Length >= 4 && int.TryParse(parts[2], out x) && int.TryParse(parts[3], out y);
                            MouseButton(btn, false, hasPos, x, y);
                        }
                    }
                    else if (cmd == "MW" && parts.Length >= 3)
                    {
                        int dx, dy;
                        if (int.TryParse(parts[1], out dx) && int.TryParse(parts[2], out dy))
                            MouseWheel(dx, dy);
                    }
                    else if (cmd == "KD" && parts.Length >= 3)
                    {
                        int vk, ext;
                        if (int.TryParse(parts[1], out vk) && int.TryParse(parts[2], out ext))
                            SendKey(vk, true, ext != 0);
                    }
                    else if (cmd == "KU" && parts.Length >= 3)
                    {
                        int vk, ext;
                        if (int.TryParse(parts[1], out vk) && int.TryParse(parts[2], out ext))
                            SendKey(vk, false, ext != 0);
                    }
                    else if (cmd == "UT" && parts.Length >= 2)
                    {
                        ushort codeUnit;
                        if (ushort.TryParse(parts[1], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out codeUnit))
                            SendUnicode(codeUnit);
                    }
                    else if (cmd == "REL")
                    {
                        ReleaseAll();
                    }
                    else if (cmd == "LOCK")
                    {
                        ReleaseAll();
                        LockWorkStation();
                    }
                    else if (cmd == "DISPLAYS")
                    {
                        Console.WriteLine(GetDisplaysLine());
                        Console.Out.Flush();
                    }
                    else if (cmd == "PING")
                    {
                        Console.WriteLine("PONG");
                        Console.Out.Flush();
                    }
                    else if (cmd == "QUIT")
                    {
                        ReleaseAll();
                        break;
                    }
                }
                catch
                {
                    // Ignore malformed command lines and stay responsive
                }
            }

            ReleaseAll();
        }
    }
}
