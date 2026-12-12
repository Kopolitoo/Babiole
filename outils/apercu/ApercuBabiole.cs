// Fournisseur de miniatures Windows pour les fichiers .babiole : l'Explorateur affiche
// l'image d'aperçu que Babiole range en tête du fichier (champ "apercu", PNG en base64).
// Compilé et enregistré par outils\associer-fichiers.ps1 (csc.exe de .NET Framework 4,
// présent sur Windows), pour l'utilisateur courant seulement.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

namespace Babiole
{
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("b824b49d-22ac-4161-ac8a-9916e8fa3f7f")]
    public interface IInitializeWithStream
    {
        void Initialize(IStream pstream, uint grfMode);
    }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("e357fccd-a995-4576-b01f-234630154e96")]
    public interface IThumbnailProvider
    {
        void GetThumbnail(uint cx, out IntPtr phbmp, out uint pdwAlpha);
    }

    [ComVisible(true), Guid("6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41"), ClassInterface(ClassInterfaceType.None)]
    public class ApercuBabiole : IInitializeWithStream, IThumbnailProvider
    {
        private const uint WTSAT_ARGB = 2;
        // On ne lit que le début du fichier : l'aperçu y est rangé.
        private const int LECTURE_MAX = 4 * 1024 * 1024;
        private IStream flux;

        public void Initialize(IStream pstream, uint grfMode)
        {
            flux = pstream;
        }

        public void GetThumbnail(uint cx, out IntPtr phbmp, out uint pdwAlpha)
        {
            phbmp = IntPtr.Zero;
            pdwAlpha = WTSAT_ARGB;
            byte[] png;
            try
            {
                png = LireApercu();
            }
            finally
            {
                // On rend le flux tout de suite : l'Explorateur ferme le fichier et Babiole
                // peut le remplacer à l'enregistrement suivant.
                if (flux != null) Marshal.ReleaseComObject(flux);
                flux = null;
            }
            if (png == null) throw new COMException("Pas d'aperçu", unchecked((int)0x80004005));
            using (var source = new Bitmap(new MemoryStream(png)))
            using (var image = new Bitmap((int)cx, (int)cx, PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(image))
                {
                    g.Clear(Color.Transparent);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    float echelle = Math.Min((float)cx / source.Width, (float)cx / source.Height);
                    float l = source.Width * echelle, h = source.Height * echelle;
                    g.DrawImage(source, (cx - l) / 2, (cx - h) / 2, l, h);
                }
                phbmp = image.GetHbitmap(Color.FromArgb(0, 0, 0, 0));
            }
        }

        private byte[] LireApercu()
        {
            var tampon = new byte[64 * 1024];
            var lu = new MemoryStream();
            IntPtr compte = Marshal.AllocCoTaskMem(4);
            try
            {
                while (lu.Length < LECTURE_MAX)
                {
                    flux.Read(tampon, tampon.Length, compte);
                    int n = Marshal.ReadInt32(compte);
                    if (n <= 0) break;
                    lu.Write(tampon, 0, n);
                }
            }
            finally
            {
                Marshal.FreeCoTaskMem(compte);
            }
            string texte = Encoding.UTF8.GetString(lu.ToArray());
            const string marque = "\"apercu\":\"data:image/png;base64,";
            int debut = texte.IndexOf(marque, StringComparison.Ordinal);
            if (debut < 0) return null;
            debut += marque.Length;
            int fin = texte.IndexOf('"', debut);
            if (fin < 0) return null;
            try
            {
                return Convert.FromBase64String(texte.Substring(debut, fin - debut));
            }
            catch (FormatException)
            {
                return null;
            }
        }
    }
}
