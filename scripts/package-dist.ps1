# After npm run build, create a direct-upload archive whose root is the site root.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$dist = Join-Path $project 'dist'
$zip = Join-Path $project 'release-dist.zip'
$temporary = Join-Path $project ('release-dist.' + [guid]::NewGuid().ToString('N') + '.tmp')

foreach ($entry in @('index.html', 'assets', 'spa-shell.html', 'edgeone.json', '_redirects', 'og-cover.jpg')) {
  if (!(Test-Path -LiteralPath (Join-Path $dist $entry))) {
    throw "Missing dist/$entry. Run npm run build before packaging."
  }
}
try {
  [IO.Compression.ZipFile]::CreateFromDirectory($dist, $temporary, [IO.Compression.CompressionLevel]::Optimal, $false)
  $archive = [IO.Compression.ZipFile]::OpenRead($temporary)
  try {
    if (!$archive.GetEntry('index.html') -or !$archive.GetEntry('edgeone.json')) {
      throw 'Invalid archive layout.'
    }
  } finally {
    $archive.Dispose()
  }
  if ([IO.File]::Exists($zip)) {
    [IO.File]::Replace($temporary, $zip, [System.Management.Automation.Language.NullString]::Value)
  } else {
    [IO.File]::Move($temporary, $zip)
  }
  Get-Item -LiteralPath $zip | Select-Object FullName, Length
} finally {
  if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
}
