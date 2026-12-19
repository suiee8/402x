import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const image='gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661';
// Pre-populate the model volume through a non-root directory in the approved bootstrap image.
const init=spawnSync('docker',['run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','-v','x402-phase1_models:/state','x402-phase1-bootstrap:local','--version'],{stdio:'inherit',windowsHide:true});
if(init.status!==0)process.exit(1);
const r=spawnSync('docker',['run','--rm','-i','--read-only','--user','65532:65532','--cap-drop','ALL',
 '--security-opt','no-new-privileges','--pids-limit','40','--memory','256m','-v','x402-phase1_models:/state',image,'--input-type=module','-'],
 {input:readFileSync('infra/containers/model.mjs'),stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:3600000});
process.exitCode=r.status??1;
