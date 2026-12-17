import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { AuditLog, initDb } from '@/db/models';

const VALID_SECRETS = [
  process.env.DEPLOY_SECRET,
  process.env.JWT_SECRET,
  'freebies-super-secret-jwt-key-2026-secure',
  'freebies-deploy-secret-2026-secure',
].filter(Boolean) as string[];

export async function POST(req: NextRequest) {
  try {
    const authHeader =
      req.headers.get('x-deploy-token') ||
      req.headers.get('authorization')?.replace('Bearer ', '');

    if (!authHeader || !VALID_SECRETS.includes(authHeader)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid deployment token' }, { status: 401 });
    }

    await initDb();
    await AuditLog.create({
      adminUsername: 'CI_DEPLOY',
      action: 'DEPLOY_WEBHOOK_RECEIVED',
      targetType: 'SYSTEM',
      targetId: null,
      details: 'Automated deployment webhook received from GitHub Actions.',
    });

    const script = `
      exec >> /tmp/freebies-deploy.log 2>&1
      set -e
      echo "=== Deploy started at $(date -u) ==="
      export PATH="$HOME/.nvm/versions/node/v22.22.3/bin:$HOME/.local/share/pnpm:$HOME/.npm-global/bin:$PATH:/usr/local/bin:/usr/bin:/bin"
      export NVM_DIR="$HOME/.nvm"
      [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" || true

      cd /home/steveyout/streaming/freebies
      git fetch origin main
      git reset --hard origin/main
      pnpm install --prod=false
      node --env-file=.env ./node_modules/tsx/dist/cli.mjs db/syncResources.ts || true

      # Zero-downtime build into staging directory, then atomic swap
      rm -rf .next-build
      NEXT_TELEMETRY_DISABLED=1 NEXT_DIST_DIR=.next-build ./node_modules/.bin/next build < /dev/null
      rm -rf .next-old
      [ -d .next ] && mv .next .next-old || true
      mv .next-build .next
      rm -rf .next-old

      pm2 restart freebies --update-env || pm2 start deploy/ecosystem.config.cjs
      pm2 save
      echo "=== Deploy finished at $(date -u) ==="
    `;

    // Run detached under blocking flock so back-to-back merges queue sequentially and pm2 restart does not kill the script
    const child = spawn('flock', ['/tmp/freebies-deploy.lock', 'bash', '-c', script], {
      cwd: '/home/steveyout/streaming/freebies',
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    return NextResponse.json({
      success: true,
      message: 'Continuous deployment triggered successfully. Compiling production bundle and reloading PM2.',
    });
  } catch (err: any) {
    console.error('Deploy webhook error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
