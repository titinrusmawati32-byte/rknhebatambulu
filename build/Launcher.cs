using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace RekonBospLauncher
{
    static class Program
    {
        const int PORT = 3470;
        static string BaseUrl = "http://127.0.0.1:" + PORT;

        static bool IsServerHealthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/health");
                req.Method = "GET";
                req.Timeout = 1000;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return (int)resp.StatusCode == 200;
                }
            }
            catch
            {
                return false;
            }
        }

        static string FindAppBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] candidates = new[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            return null;
        }

        [STAThread]
        static void Main()
        {
            string exePath = Application.ExecutablePath;
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string appDir = Path.Combine(baseDir, "app");
            string nodeExe = Path.Combine(baseDir, "node.exe");
            string serverJs = Path.Combine(appDir, "server.js");

            if (!File.Exists(nodeExe) || !File.Exists(serverJs))
            {
                MessageBox.Show(
                    "File aplikasi tidak lengkap (node.exe atau app\\server.js tidak ditemukan).",
                    "REKON BOSP AMBULU",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            string userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RekonBospAmbulu"
            );
            string exportsDir = Path.Combine(userDataDir, "exports");
            string profileDir = Path.Combine(userDataDir, "browser-profile");
            Directory.CreateDirectory(exportsDir);
            Directory.CreateDirectory(profileDir);

            Process nodeProc = null;
            if (!IsServerHealthy())
            {
                var psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + serverJs + "\"",
                    WorkingDirectory = appDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                psi.EnvironmentVariables["PORT"] = PORT.ToString();
                psi.EnvironmentVariables["REKON_RESOURCES_DIR"] = appDir;
                psi.EnvironmentVariables["REKON_EXPORTS_DIR"] = exportsDir;
                psi.EnvironmentVariables["REKON_LITE_DESKTOP"] = "1";
                psi.EnvironmentVariables["REKON_LAUNCHER_EXE"] = exePath;

                nodeProc = Process.Start(psi);

                bool ready = false;
                for (int i = 0; i < 40; i++)
                {
                    if (IsServerHealthy()) { ready = true; break; }
                    if (nodeProc != null && nodeProc.HasExited) break;
                    Thread.Sleep(200);
                }

                if (!ready)
                {
                    try { if (nodeProc != null && !nodeProc.HasExited) nodeProc.Kill(); } catch { }
                    MessageBox.Show(
                        "Server lokal REKON BOSP gagal dimulai di port " + PORT + ".",
                        "REKON BOSP AMBULU",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }
            }

            string browserExe = FindAppBrowser();
            if (browserExe != null)
            {
                var bPsi = new ProcessStartInfo
                {
                    FileName = browserExe,
                    Arguments = string.Format(
                        "--app=\"{0}\" --user-data-dir=\"{1}\" --window-size=1280,820 --no-first-run --no-default-browser-check",
                        BaseUrl,
                        profileDir
                    ),
                    UseShellExecute = false
                };
                var browserProc = Process.Start(bPsi);
                if (browserProc != null)
                {
                    browserProc.WaitForExit();
                }
            }
            else
            {
                Process.Start(new ProcessStartInfo(BaseUrl) { UseShellExecute = true });
                MessageBox.Show(
                    "REKON BOSP AMBULU berjalan di browser.\nKlik OK hanya jika Anda sudah selesai dan ingin menutup server lokal.",
                    "REKON BOSP AMBULU",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
            }

            if (nodeProc != null)
            {
                try { if (!nodeProc.HasExited) nodeProc.Kill(); } catch { }
            }
        }
    }
}
