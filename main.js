const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { dialog } = require('electron');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: false,
      allowRunningInsecureContent: false,
      experimentalFeatures: false
    },
    titleBarStyle: 'hiddenInset',
    frame: false,
    show: false,
    backgroundColor: '#1a1a2e'
  });

  mainWindow.loadFile('index.html');
  
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Window controls
ipcMain.handle('window-minimize', () => {
  mainWindow.minimize();
});

ipcMain.handle('window-maximize', () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.handle('window-close', () => {
  mainWindow.close();
});

ipcMain.handle('open-external', (event, url) => {
  shell.openExternal(url);
});

ipcMain.handle('browse-local-music', async () => {
  try {
    // Get the user's Music folder
    const musicDir = path.join(os.homedir(), 'Music');
    
    if (!fs.existsSync(musicDir)) {
      return [];
    }
    
    const files = [];
    const musicExtensions = ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.wma'];
    
    function scanDirectory(dir, maxDepth = 2, currentDepth = 0) {
      if (currentDepth >= maxDepth) return;
      
      try {
        const items = fs.readdirSync(dir);
        
        for (const item of items) {
          // Skip hidden files and system folders
          if (item.startsWith('.') || item === 'Music') continue;
          
          const fullPath = path.join(dir, item);
          
          try {
            const stat = fs.statSync(fullPath);
            
            if (stat.isDirectory() && currentDepth < maxDepth - 1) {
              scanDirectory(fullPath, maxDepth, currentDepth + 1);
            } else if (stat.isFile()) {
              const ext = path.extname(item).toLowerCase();
              if (musicExtensions.includes(ext)) {
                files.push({
                  name: path.basename(item, ext),
                  path: fullPath,
                  size: stat.size,
                  extension: ext
                });
              }
            }
          } catch (statError) {
            // Skip files/folders we can't access
            console.log('Skipping inaccessible item:', fullPath);
          }
        }
      } catch (error) {
        console.log('Error scanning directory:', dir, error.message);
      }
    }
    
    scanDirectory(musicDir);
    
    // Sort by name and limit to first 50 files
    return files.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 50);
    
  } catch (error) {
    console.error('Error browsing local music:', error);
    return [];
  }
});
