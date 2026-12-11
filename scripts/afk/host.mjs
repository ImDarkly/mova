const windowsVariables = [
  "APPDATA", "COMSPEC", "LOCALAPPDATA", "PATHEXT", "PROGRAMDATA", "PROGRAMFILES",
  "PROGRAMFILES(X86)", "PROGRAMW6432", "SYSTEMDRIVE", "SYSTEMROOT", "USERDOMAIN",
  "USERNAME", "USERPROFILE", "WINDIR",
]

export function hostEnvironment(platform = process.platform, source = process.env) {
  const names = new Set(["PATH", ...(platform === "win32" ? windowsVariables : [])])
  return Object.fromEntries(Object.entries(source).filter(([name]) => names.has(name.toUpperCase())))
}

export function dockerUserArgs(platform = process.platform, getIds = process) {
  return platform === "win32" ? [] : ["--user", `${getIds.getuid()}:${getIds.getgid()}`]
}
