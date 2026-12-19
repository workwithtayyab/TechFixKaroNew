import type { Config } from '@react-router/dev/config';
import { vercelPreset } from '@vercel/react-router/vite';

const isVercelBuild = process.env.VERCEL === '1';

export default {
	appDirectory: 'src',
	// Keep Vercel's function bundle inside apps/web so its external packages can
	// resolve from apps/web/node_modules. Local builds stay in the monorepo dist.
	buildDirectory: isVercelBuild ? 'build' : '../../dist/apps/web',
	ssr: true,
	presets: [vercelPreset()],
} satisfies Config;
