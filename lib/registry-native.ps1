$ErrorActionPreference = 'Stop'
$op = $args[0]; $name = $args[1]
$runKey = 'Software\Microsoft\Windows\CurrentVersion\Run'
if ($name -notin @('DSH.LaunchAtLogin', 'DeepSeekHarness')) { throw 'invalid-name' }
if ($op -notin @('get','set','delete')) { throw 'invalid-operation' }
$source = @'
using System;
using System.Runtime.InteropServices;
public static class DshRegRaw {
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] public static extern int RegOpenKeyEx(IntPtr h, string sub, int opt, int access, out IntPtr result);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] public static extern int RegQueryValueEx(IntPtr h, string name, IntPtr reserved, out int type, byte[] data, ref int size);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] public static extern int RegSetValueEx(IntPtr h, string name, int reserved, int type, byte[] data, int size);
 [DllImport("advapi32.dll")] public static extern int RegDeleteValue(IntPtr h, string name);
 [DllImport("advapi32.dll")] public static extern int RegCloseKey(IntPtr h);
 public static readonly IntPtr HKCU = new IntPtr(unchecked((int)0x80000001));
} 
'@
Add-Type -TypeDefinition $source
$key = [IntPtr]::Zero; $access = if ($op -eq 'get') { 0x0001 } else { 0x0002 }; $status = [DshRegRaw]::RegOpenKeyEx([DshRegRaw]::HKCU, $runKey, 0, $access, [ref]$key)
if ($status -ne 0) { throw "RegOpenKeyEx:$status" }
try {
 if ($op -eq 'get') {
   [int]$type = 0; [int]$size = 0; $status = [DshRegRaw]::RegQueryValueEx($key, $name, [IntPtr]::Zero, [ref]$type, $null, [ref]$size)
   if ($status -eq 2) { 'null'; exit 0 }; if ($status -ne 0 -and $status -ne 234) { throw "RegQueryValueEx:$status" }
   if ($size -lt 0 -or $size -gt 1048576) { throw 'value-too-large' }
   $buf = New-Object byte[] $size; $actual = $size; $status = [DshRegRaw]::RegQueryValueEx($key, $name, [IntPtr]::Zero, [ref]$type, $buf, [ref]$actual)
   if ($status -ne 0 -or $actual -ne $size) { throw "RegQueryValueEx:$status" }
   @{ type=$type; data=[Convert]::ToBase64String($buf) } | ConvertTo-Json -Compress; exit 0
 }
 if ($op -eq 'set') {
   if ($args.Count -ne 4) { throw 'invalid-set-arguments' }; $type = 0; if (-not [int]::TryParse($args[2], [ref]$type) -or $type -lt 0 -or $type -gt 11) { throw 'invalid-registry-type' }
   try { $bytes = [Convert]::FromBase64String($args[3]) } catch { throw 'invalid-base64' }; if ($bytes.Length -gt 1048576) { throw 'value-too-large' }
   $status = [DshRegRaw]::RegSetValueEx($key, $name, 0, $type, $bytes, $bytes.Length); if ($status -ne 0) { throw "RegSetValueEx:$status" }; 'null'; exit 0
 }
 $status = [DshRegRaw]::RegDeleteValue($key, $name); if ($status -ne 0 -and $status -ne 2) { throw "RegDeleteValue:$status" }; 'null'; exit 0
} finally { [void][DshRegRaw]::RegCloseKey($key) }
