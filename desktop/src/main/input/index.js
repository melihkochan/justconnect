const Win32InputDriver = require('./win32');
const DarwinInputDriver = require('./darwin');
const LinuxInputDriver = require('./linux');

function createInputDriver() {
  if (process.platform === 'win32') return new Win32InputDriver();
  if (process.platform === 'darwin') return new DarwinInputDriver();
  return new LinuxInputDriver();
}

module.exports = { createInputDriver };
