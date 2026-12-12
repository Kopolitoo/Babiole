// Fenetre propre de Babiole : un mini navigateur (WebView2, le moteur d'Edge deja present dans
// Windows) sans onglets ni barre d'adresse. Le programme s'appelle Babiole.exe et porte l'icone
// du logiciel : les outils d'accessibilite (Vocea...) le voient comme une application et non
// comme une fenetre de navigateur internet.
//
// Compile par outils/fenetre/construire.ps1 (csc.exe de .NET Framework 4, deja dans Windows).
// Usage : Babiole.exe <adresse de la page>
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Babiole")]
[assembly: System.Reflection.AssemblyProduct("Babiole")]
[assembly: System.Reflection.AssemblyDescription("Babiole, dessin 3D")]

namespace Babiole
{
    public class Fenetre : Form
    {
        private readonly WebView2 vue;
        private readonly string adresse;
        private bool pleinEcran;
        private FormWindowState etatAvant = FormWindowState.Maximized;

        public Fenetre(string adresse)
        {
            this.adresse = adresse;
            Text = "Babiole";
            Name = "Babiole";
            BackColor = Color.FromArgb(244, 246, 249);
            StartPosition = FormStartPosition.WindowsDefaultBounds;
            WindowState = FormWindowState.Maximized;
            MinimumSize = new Size(800, 600);
            string icone = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "babiole.ico");
            if (File.Exists(icone)) Icon = new Icon(icone);

            vue = new WebView2();
            vue.Dock = DockStyle.Fill;
            vue.DefaultBackgroundColor = BackColor;
            // Profil propre a Babiole, a cote de ses reglages.
            string donnees = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Babiole", "Fenetre");
            vue.CreationProperties = new CoreWebView2CreationProperties { UserDataFolder = donnees };
            vue.CoreWebView2InitializationCompleted += Pret;
            Controls.Add(vue);
            Load += delegate { vue.Source = new Uri(this.adresse); };
        }

        private void Pret(object sender, CoreWebView2InitializationCompletedEventArgs e)
        {
            if (!e.IsSuccess)
            {
                // Moteur WebView2 absent : on ouvre la page dans le navigateur par defaut.
                MessageBox.Show(
                    "Le moteur WebView2 de Microsoft est introuvable : Babiole s'ouvre dans le navigateur.\n\n"
                    + (e.InitializationException != null ? e.InitializationException.Message : ""),
                    "Babiole", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Ouvrir(adresse);
                Close();
                return;
            }
            CoreWebView2 coeur = vue.CoreWebView2;
            CoreWebView2Settings reglages = coeur.Settings;
            // Les raccourcis du navigateur (Ctrl+P, Ctrl+F, F5...) laissent la place a ceux de Babiole.
            reglages.AreBrowserAcceleratorKeysEnabled = false;
            reglages.AreDefaultContextMenusEnabled = false;
            reglages.AreDevToolsEnabled = false;
            reglages.IsStatusBarEnabled = false;
            reglages.IsZoomControlEnabled = false;
            reglages.IsPasswordAutosaveEnabled = false;
            reglages.IsGeneralAutofillEnabled = false;
            coeur.DocumentTitleChanged += delegate
            {
                string titre = coeur.DocumentTitle;
                Text = string.IsNullOrEmpty(titre) || titre == "Babiole" ? "Babiole" : titre;
            };
            // Bouton Plein ecran et F11 de Babiole : la fenetre passe en plein ecran.
            coeur.ContainsFullScreenElementChanged += delegate { PleinEcran(coeur.ContainsFullScreenElement); };
            // Liens vers l'exterieur : dans le navigateur par defaut, jamais dans la fenetre.
            coeur.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs a)
            {
                a.Handled = true;
                Ouvrir(a.Uri);
            };
            coeur.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs a)
            {
                Uri cible;
                if (Uri.TryCreate(a.Uri, UriKind.Absolute, out cible) && !Local(cible))
                {
                    a.Cancel = true;
                    Ouvrir(a.Uri);
                }
            };
        }

        private static bool Local(Uri cible)
        {
            return cible.Scheme == "about" || cible.Scheme == "blob" || cible.Scheme == "data"
                || cible.Host == "localhost" || cible.Host == "127.0.0.1";
        }

        private static void Ouvrir(string lien)
        {
            if (!lien.StartsWith("http://") && !lien.StartsWith("https://")) return;
            try { Process.Start(new ProcessStartInfo(lien) { UseShellExecute = true }); }
            catch (Exception) { }
        }

        private void PleinEcran(bool actif)
        {
            if (actif == pleinEcran) return;
            pleinEcran = actif;
            if (actif)
            {
                etatAvant = WindowState;
                FormBorderStyle = FormBorderStyle.None;
                // Repasser par Normal : sinon Windows garde la barre des taches visible.
                WindowState = FormWindowState.Normal;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                WindowState = etatAvant;
            }
        }

        [STAThread]
        public static int Main(string[] args)
        {
            string adresse = args.Length > 0 ? args[0] : "http://localhost:5173/";
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Fenetre(adresse));
            return 0;
        }
    }
}
