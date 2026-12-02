// Stands in for FFmpeg in the tests: writes its own arguments to the output file (the last argument), as a clip, or fails as FFmpeg
// does when its first argument is "fail", saying why on stderr.
import { writeFileSync } from 'node:fs';

const [mode, ...args] = process.argv.slice(2);
if (mode === 'fail') {
  process.stderr.write('Invalid data found when processing input\n');
  process.exit(1);
}
writeFileSync(args.at(-1), JSON.stringify(args), { flag: 'wx' });
