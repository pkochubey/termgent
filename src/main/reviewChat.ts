import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function findChatProcess(shellPid: number): Promise<number | undefined> {
  const script = `
    $ErrorActionPreference = 'Stop'
    $parents = @(${Number(shellPid)})
    for ($depth = 0; $depth -lt 8 -and $parents.Count; $depth++) {
      $next = @()
      foreach ($parentId in $parents) {
        foreach ($child in (Get-CimInstance Win32_Process -Filter "ParentProcessId = $parentId")) {
          if ($child.Name -match '^(codex|claude|qwen|qwen-code|agy|copilot)\\.exe$' -or
              ($child.Name -eq 'node.exe' -and $child.CommandLine -match '(?:@anthropic-ai[\\\\/]claude-code|@openai[\\\\/]codex|@qwen-code[\\\\/]qwen-code|[\\\\/]qwen-code[\\\\/]|@github[\\\\/]copilot)[\\\\/\\s"]?')) {
            $child.ProcessId
            return
          }
          if ($child.Name -match '^(cmd|powershell|pwsh|bash|sh|node|npm|npx|gh)\\.exe$') { $next += $child.ProcessId }
        }
      }
      $parents = $next
    }`;
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, timeout: 5000,
  });
  return Number(stdout.trim()) || undefined;
}
