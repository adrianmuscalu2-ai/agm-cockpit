$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class AgmTestJob
{
    private const uint ExtendedLimits = 9;
    private const uint KillOnClose = 0x2000;

    [StructLayout(LayoutKind.Sequential)] private struct IoCounters { public ulong A,B,C,D,E,F; }
    [StructLayout(LayoutKind.Sequential)] private struct BasicLimits {
        public long A,B; public uint Flags; public UIntPtr C,D; public uint E; public UIntPtr F; public uint G,H;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ExtendedLimitsInfo {
        public BasicLimits Basic; public IoCounters Io; public UIntPtr A,B,C,D;
    }

    [DllImport("kernel32.dll", SetLastError=true)] private static extern IntPtr CreateJobObject(IntPtr a, string n);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool SetInformationJobObject(IntPtr j,uint c,ref ExtendedLimitsInfo i,uint l);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool AssignProcessToJobObject(IntPtr j,IntPtr p);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool CloseHandle(IntPtr h);

    public static IntPtr Create() {
        var j=CreateJobObject(IntPtr.Zero,null); if(j==IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        var i=new ExtendedLimitsInfo(); i.Basic.Flags=KillOnClose;
        if(!SetInformationJobObject(j,ExtendedLimits,ref i,(uint)Marshal.SizeOf(i))){CloseHandle(j);throw new Win32Exception(Marshal.GetLastWin32Error());}
        return j;
    }
    public static void Assign(IntPtr j,Process p){if(!AssignProcessToJobObject(j,p.Handle))throw new Win32Exception(Marshal.GetLastWin32Error());}
    public static void Close(IntPtr j){if(j!=IntPtr.Zero)CloseHandle(j);}
}
'@

$job = [IntPtr]::Zero
$wrapper = $null
$child = $null
try {
    $job = [AgmTestJob]::Create()
    $wrapper = Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/c','powershell.exe -NoProfile -Command "Start-Sleep -Seconds 600"' -PassThru -WindowStyle Hidden
    [AgmTestJob]::Assign($job, $wrapper)
    Start-Sleep -Milliseconds 500
    $child = @(Get-CimInstance Win32_Process | Where-Object ParentProcessId -eq $wrapper.Id)
    if (-not $child) { throw 'ISOLATION_CHILD_NOT_FOUND' }
    $before = [pscustomobject]@{ wrapperPid=$wrapper.Id; childPids=@($child.ProcessId); childCount=$child.Count }
    [AgmTestJob]::Close($job); $job=[IntPtr]::Zero
    $wrapper.WaitForExit(10000)
    Start-Sleep -Milliseconds 500
    $wrapperAlive = -not $wrapper.HasExited
    $childAlive = @(Get-CimInstance Win32_Process | Where-Object ProcessId -in @($child.ProcessId)).Count -gt 0
    if ($wrapperAlive -or $childAlive) { throw 'ISOLATION_JOB_CLOSE_DID_NOT_REAP_TREE' }
    [pscustomobject]@{ contract='agm-process-job-isolation.v1'; verdict='PASS'; before=$before; wrapperExited=(-not $wrapperAlive); childrenExited=(-not $childAlive); port3000Touched=$false } | ConvertTo-Json -Depth 8
} finally {
    if ($job -ne [IntPtr]::Zero) { [AgmTestJob]::Close($job) }
    if ($wrapper -and -not $wrapper.HasExited) { $wrapper.WaitForExit(3000) | Out-Null }
}
