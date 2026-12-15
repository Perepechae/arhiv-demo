import { cp, copyFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
await cp(path.join(root, 'licenses'), path.join(root, 'dist', 'licenses'), { recursive: true });
await copyFile(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(root, 'dist', 'THIRD_PARTY_NOTICES.md'));
