Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strPath = fso.GetParentFolderName(WScript.ScriptFullName)
localApp = WshShell.ExpandEnvironmentStrings("%LOCALAPPDATA%")
ngrokPath = localApp & "\ngrok\ngrok.exe"
If Not fso.FileExists(ngrokPath) Then
  ngrokPath = localApp & "\Microsoft\WinGet\Links\ngrok.exe"
End If
If Not fso.FileExists(ngrokPath) Then
  ngrokPath = "ngrok"
End If

WshShell.Run "cmd /c """"" & strPath & "\start.bat"" --run-server""", 0, False
WScript.Sleep 2000
WshShell.Run "cmd /c """"" & strPath & "\start.bat"" --run-ngrok """ & ngrokPath & """""", 0, False
