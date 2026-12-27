// Asks before installing a downloaded update. Resolves to true when the install was started.
async function askInstallUpdate({ dialog, autoUpdater, texts, version }) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'Wavelength',
    message: texts.updateReadyTitle(version),
    detail: texts.updateReadyBody,
    buttons: [texts.updateNow, texts.updateLater],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  if (response !== 0) return false;
  autoUpdater.quitAndInstall(true, true); // silent, start the new version afterwards
  return true;
}

module.exports = { askInstallUpdate };
