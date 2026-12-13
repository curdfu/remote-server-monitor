const icons = new Map([
  ['sqlservr', 'db'],
  ['msedge', 'edge'],
  ['dotnet', 'shell'],
  ['powershell', 'shell'],
  ['pwsh', 'shell'],
  ['cmd', 'shell'],
  ['msmpeng', 'shield'],
  ['system', 'win'],
  ['svchost', 'win'],
  ['code', 'code'],
  ['onedrive', 'cloud'],
  ['explorer', 'folder']
]);

export function fallbackIcon(processName: string) {
  return icons.get(processName.trim().toLowerCase().replace(/\.exe$/, '')) ?? 'app';
}
