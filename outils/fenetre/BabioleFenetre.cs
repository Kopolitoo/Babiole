// Fenetre propre de Babiole : un mini navigateur (WebView2, le moteur d'Edge deja present dans
// Windows) sans onglets ni barre d'adresse. Le programme s'appelle Babiole.exe et porte l'icone
// du logiciel : les outils d'accessibilite (Vocea...) le voient comme une application et non
// comme une fenetre de navigateur internet.
//
// Compile par outils/fenetre/construire.ps1 (csc.exe de .NET Framework 4, deja dans Windows).
// Usage : Babiole.exe [adresse de la page | fichier .babiole, .stl ou .obj a ouvrir]
//
// Version installee (installateur/Babiole.iss) : node\node.exe et serveur\babiole-serveur.mjs
// sont a cote de Babiole.exe. Babiole.exe demarre alors lui-meme le serveur cache s'il ne
// repond pas encore : le menu Demarrer, le Bureau, une epingle de la barre des taches ou un
// double-clic sur un fichier lancent tous Babiole.exe directement.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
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

        // Port de la version installee : pas 5173, celui du serveur de developpement, pour que
        // les deux versions ne se melangent pas (memoire du navigateur, mode hors-ligne).
        private const int PortInstalle = 5180;

        private static string Dossier
        {
            get { return AppDomain.CurrentDomain.BaseDirectory; }
        }

        // Version installee : le serveur et node.exe sont livres a cote de Babiole.exe.
        private static bool Installe
        {
            get
            {
                return File.Exists(Path.Combine(Dossier, "node", "node.exe"))
                    && File.Exists(Path.Combine(Dossier, "serveur", "babiole-serveur.mjs"));
            }
        }

        private static bool Repond(string adresse)
        {
            try
            {
                HttpWebRequest demande = (HttpWebRequest)WebRequest.Create(adresse + "__babiole/vie");
                demande.Timeout = 2000;
                demande.Proxy = null;
                using (HttpWebResponse reponse = (HttpWebResponse)demande.GetResponse())
                    return reponse.StatusCode == HttpStatusCode.OK;
            }
            catch (Exception)
            {
                return false;
            }
        }

        // Demarre le serveur cache (node.exe) et attend qu'il reponde. Rend un message d'erreur,
        // ou null quand tout va bien.
        private static string DemarrerServeur(string adresse)
        {
            string journaux = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Babiole", "journaux");
            Directory.CreateDirectory(journaux);
            ProcessStartInfo depart = new ProcessStartInfo(Path.Combine(Dossier, "node", "node.exe"))
            {
                Arguments = "\"" + Path.Combine(Dossier, "serveur", "babiole-serveur.mjs") + "\"",
                WorkingDirectory = Dossier,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            depart.EnvironmentVariables["BABIOLE_PORT"] = PortInstalle.ToString();
            depart.EnvironmentVariables["BABIOLE_ARRET_AUTO"] = "1";
            depart.EnvironmentVariables["BABIOLE_APPLI"] = Path.Combine(Dossier, "app");
            depart.EnvironmentVariables["BABIOLE_JOURNAL"] = Path.Combine(journaux, "serveur.log");
            // Dossier Images reel de l'utilisateur (OneDrive compris) : les designs vont dans Images\Babiole.
            depart.EnvironmentVariables["BABIOLE_IMAGES"] = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
            try
            {
                Process.Start(depart);
            }
            catch (Exception e)
            {
                return "Le serveur de Babiole n'a pas pu demarrer : " + e.Message;
            }
            DateTime limite = DateTime.Now.AddSeconds(60);
            while (!Repond(adresse))
            {
                if (DateTime.Now > limite)
                    return "Le serveur de Babiole ne repond pas. Voir le fichier " + Path.Combine(journaux, "serveur.log");
                Thread.Sleep(300);
            }
            return null;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string argument = args.Length > 0 ? args[0] : "";
            bool installe = Installe;
            string racine = installe ? "http://localhost:" + PortInstalle + "/" : "http://localhost:5173/";
            string adresse;
            if (argument.StartsWith("http://") || argument.StartsWith("https://"))
                adresse = argument;
            else if (argument != "")
                // Fichier ouvert d'un double-clic dans l'Explorateur : la page le demande au serveur.
                adresse = racine + "?ouvrir=" + Uri.EscapeDataString(Path.GetFullPath(argument));
            else
                adresse = racine;
            if (installe && !Repond(racine))
            {
                string erreur = DemarrerServeur(racine);
                if (erreur != null)
                {
                    MessageBox.Show(erreur, "Babiole", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return 1;
                }
            }
            Application.Run(new Fenetre(adresse));
            return 0;
        }
    }
}
