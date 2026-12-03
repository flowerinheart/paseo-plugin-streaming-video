// Run with a private JSON file containing an installed-plugin prepare RPC result.
// Never commit that file; it contains a one-time playback capability.
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const data = JSON.parse(await readFile(process.argv[2], 'utf8'));
const url = new URL(data.url);
// Browser verification on loopback; public TLS is verified separately.
const local = new URL(url.pathname + url.hash, 'http://127.0.0.1:9780').href;
try {
 await run('opencli', ['browser', '--session', 'streaming-verification', 'open', local]);
 const script = `(async()=>{
  const v=document.getElementById('video'); v.muted=true;
  const start=performance.now(); await v.play();
  await new Promise(r=>v.requestVideoFrameCallback(r)); v.pause();
  const first={ms:performance.now()-start,duration:v.duration,buffered:Array.from({length:v.buffered.length},(_,i)=>[v.buffered.start(i),v.buffered.end(i)])};
  const seekStart=performance.now(); v.currentTime=Math.max(0,v.duration-30);
  await new Promise(r=>v.addEventListener('seeked',r,{once:true}));
  await v.play(); await new Promise(r=>v.requestVideoFrameCallback(r)); v.pause();
  return {first,seek:{ms:performance.now()-seekStart,time:v.currentTime},error:v.error?.message||null};
 })()`;
 const { stdout } = await run('opencli', ['browser', '--session', 'streaming-verification', 'eval', script], { timeout: 60000 });
 const result = JSON.parse(stdout);
 if (!result.ok || result.data.error) throw Error('Playback verification failed');
 console.log(JSON.stringify(result.data,null,2));
 if (process.argv[3]) await writeFile(process.argv[3],JSON.stringify(result.data,null,2));
} catch {
 // Do not print subprocess arguments or output that could contain the grant.
 console.error('Browser verification failed; inspect the local browser. No credentials logged.');
 process.exitCode=1;
}
