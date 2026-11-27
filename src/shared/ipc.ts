export const IPC = {
  getBootstrap: 'launcher:get-bootstrap',
  getConfig: 'launcher:get-config',
  saveConfig: 'launcher:save-config',
  runTask: 'launcher:run-task',
  openConfigFolder: 'launcher:open-config-folder',
  pickExecutable: 'launcher:pick-executable',
  pickFolder: 'launcher:pick-folder',
  importConfigPreview: 'launcher:import-config-preview',
  importConfigApply: 'launcher:import-config-apply',
  exportConfig: 'launcher:export-config',
  restoreSeedConfig: 'launcher:restore-seed-config',
  getTransferSettings: 'launcher:get-transfer-settings',
  chooseBackupFolder: 'launcher:choose-backup-folder',
  editorDirty: 'launcher:editor-dirty',
  runEvent: 'launcher:run-event'
} as const
