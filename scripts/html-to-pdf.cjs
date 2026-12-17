// Renders an HTML file to PDF with Electron's Chromium (printToPDF). Usage: electron scripts/html-to-pdf.cjs <in.html> <out.pdf>
const { app, BrowserWindow } = require('electron'); const fs = require('fs'); const path = require('path');
const [inFile, outFile] = process.argv.slice(-2).map((p) => path.resolve(p));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1200, height: 1600, webPreferences: { sandbox: true, javascript: false } });
  await w.loadFile(inFile); await new Promise((r) => setTimeout(r, 1500));
  const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.55, right: 0.55 }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888;font-family:sans-serif">Orsen Folio 1.0.0 — User Guide · <span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
  fs.writeFileSync(outFile, pdf); console.log('pdf bytes', pdf.length); app.quit();
});
