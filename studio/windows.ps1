param([Parameter(Mandatory)][string]$ElectronDirectory)
$ErrorActionPreference='Stop'
$dir=Resolve-Path $ElectronDirectory
$dest=Join-Path $dir 'resources/app'
New-Item -Type Directory -Force $dest | Out-Null
Copy-Item -Force studio/electron.cjs,studio/preload.cjs,studio/account-desktop.cjs,studio/workspace-desktop.cjs,studio/workspace-worker.cjs,studio/endpoint.json,LICENSE,THIRD_PARTY_NOTICES.md $dest
Copy-Item -Recurse -Force .artifacts/web $dest
'{"name":"kejicode-studio","productName":"Kejicode Studio","version":"0.1.0","main":"electron.cjs"}' | Set-Content "$dest/package.json" -Encoding ascii
node -e "const req=require('node:module').createRequire(require.resolve('vite'));req('esbuild').buildSync({entryPoints:['src/studio/gateway.ts'],platform:'node',format:'cjs',bundle:true,outfile:process.argv[1]})" "$dest/relay.cjs"
if($LASTEXITCODE){throw 'Relay build failed'}
node -e "const req=require('node:module').createRequire(require.resolve('vite'));req('esbuild').buildSync({entryPoints:['src/host/storage/StudioWorkspaceRepository.ts'],platform:'node',format:'cjs',bundle:true,outfile:process.argv[1]})" "$dest/workspace-repository.cjs"
if($LASTEXITCODE){throw 'Workspace repository build failed'}
if(Test-Path "$dir/electron.exe"){Rename-Item "$dir/electron.exe" 'Kejicode Studio.exe'}
tar -a -cf .artifacts/Kejicode-Studio-win-x64.zip -C $dir .
if($LASTEXITCODE){throw 'Packaging failed'}
