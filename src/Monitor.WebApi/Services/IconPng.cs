using System.Buffers.Binary;
using System.IO.Compression;
using System.Runtime.InteropServices;

namespace Monitor.WebApi.Services;

internal static class IconPng
{
    private const int Size = 32;
    private const int Stride = Size * 4;
    private const uint DrawNormal = 3;

    public static byte[]? Extract(string path)
    {
        // 只提取文件中第一组图标资源，不走 Shell 文件关联、扩展处理器或程序启动路径。
        if (PrivateExtractIcons(path, 0, Size, Size, out var icon, 0, 1, 0) != 1 || icon == 0)
        {
            return null;
        }

        var dc = CreateCompatibleDC(0);
        var header = new BitmapInfoHeader { Length = 40, Width = Size, Height = -Size, Planes = 1, Bits = 32 };
        var bitmap = CreateDIBSection(dc, ref header, 0, out var pixels, 0, 0);
        var previous = bitmap != 0 ? SelectObject(dc, bitmap) : 0;
        try
        {
            if (previous == 0 || pixels == 0)
            {
                return null;
            }

            // 分别合成到黑、白底，从色差还原透明度，兼容传统 AND 掩码和带 alpha 的图标。
            var black = new byte[Stride * Size];
            var white = new byte[Stride * Size];
            Array.Fill(white, byte.MaxValue);
            return Draw(black) && Draw(white) ? Encode(black, white) : null;
        }
        finally
        {
            if (previous != 0) SelectObject(dc, previous);
            if (bitmap != 0) DeleteObject(bitmap);
            if (dc != 0) DeleteDC(dc);
            DestroyIcon(icon);
        }

        bool Draw(byte[] buffer)
        {
            Marshal.Copy(buffer, 0, pixels, buffer.Length);
            if (!DrawIconEx(dc, 0, 0, icon, Size, Size, 0, 0, DrawNormal) || !GdiFlush())
            {
                return false;
            }

            Marshal.Copy(pixels, buffer, 0, buffer.Length);
            return true;
        }
    }

    private static byte[]? Encode(byte[] black, byte[] white)
    {
        // 固定尺寸、每行首字节为 PNG 过滤器 0。DIB 是预乘后的 BGRA，PNG 需要非预乘 RGBA。
        var rows = new byte[(Stride + 1) * Size];
        var visible = false;
        for (var i = 0; i < black.Length; i += 4)
        {
            var alpha = Math.Clamp(255 - white[i] + black[i], 0, 255);
            if (alpha == 0) continue;

            visible = true;
            var offset = i + i / Stride + 1;
            for (var channel = 0; channel < 3; channel++)
            {
                rows[offset + channel] = (byte)Math.Min(255, (black[i + 2 - channel] * 255 + alpha / 2) / alpha);
            }
            rows[offset + 3] = (byte)alpha;
        }

        if (!visible) return null;
        using var compressed = new MemoryStream();
        using (var zlib = new ZLibStream(compressed, CompressionLevel.Fastest, leaveOpen: true))
        {
            zlib.Write(rows);
        }

        using var png = new MemoryStream();
        png.Write([137, 80, 78, 71, 13, 10, 26, 10]);
        WriteChunk(png, "IHDR"u8, [0, 0, 0, Size, 0, 0, 0, Size, 8, 6, 0, 0, 0]);
        WriteChunk(png, "IDAT"u8, compressed.GetBuffer().AsSpan(0, (int)compressed.Length));
        WriteChunk(png, "IEND"u8, []);
        return png.ToArray();
    }

    private static void WriteChunk(MemoryStream stream, ReadOnlySpan<byte> name, ReadOnlySpan<byte> data)
    {
        Span<byte> number = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(number, data.Length);
        stream.Write(number);
        var start = (int)stream.Position;
        stream.Write(name);
        stream.Write(data);

        var crc = uint.MaxValue;
        foreach (var b in stream.GetBuffer().AsSpan(start, name.Length + data.Length))
        {
            crc ^= b;
            for (var i = 0; i < 8; i++)
            {
                crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xEDB88320u : 0);
            }
        }
        BinaryPrimitives.WriteUInt32BigEndian(number, ~crc);
        stream.Write(number);
    }

    [StructLayout(LayoutKind.Sequential, Size = 40)]
    private struct BitmapInfoHeader
    {
        public uint Length;
        public int Width, Height;
        public ushort Planes, Bits;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern uint PrivateExtractIcons(string path, int index, int width, int height,
        out nint icon, nint iconId, uint count, uint flags);

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(nint icon);

    [DllImport("user32.dll")]
    private static extern bool DrawIconEx(nint dc, int x, int y, nint icon, int width, int height,
        uint frame, nint brush, uint flags);

    [DllImport("gdi32.dll")]
    private static extern nint CreateCompatibleDC(nint dc);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(nint dc);

    [DllImport("gdi32.dll")]
    private static extern nint CreateDIBSection(nint dc, ref BitmapInfoHeader header, uint usage,
        out nint bits, nint section, uint offset);

    [DllImport("gdi32.dll")]
    private static extern nint SelectObject(nint dc, nint obj);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(nint obj);

    [DllImport("gdi32.dll")]
    private static extern bool GdiFlush();
}
