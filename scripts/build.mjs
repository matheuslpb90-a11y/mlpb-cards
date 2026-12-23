// Build usado na hospedagem (Vercel). Prepara o banco automaticamente:
//  1. gera o cliente do banco
//  2. cria/atualiza as tabelas (prisma db push)
//  3. cria o usuário administrador (prisma db seed)
//  4. gera o site (next build)
// Se o banco ainda não estiver conectado, o site é gerado mesmo assim e avisa no log.
import { execSync } from "node:child_process";

const env = { ...process.env };
// A integração Neon da Vercel cria DATABASE_URL (com pool) e DATABASE_URL_UNPOOLED (direta).
env.DATABASE_URL_UNPOOLED ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL || "";
env.DATABASE_URL ||= env.POSTGRES_PRISMA_URL || env.POSTGRES_URL || env.DATABASE_URL_UNPOOLED || "";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env });

run("prisma generate");
if (env.DATABASE_URL) {
  // MLPB Japão: as views do cliente saem antes e voltam depois (prisma/jp-rls.sql)
  try { run("prisma db execute --file prisma/jp-pre.sql --schema prisma/schema.prisma"); }
  catch { console.warn("\n⚠️  Não foi possível rodar prisma/jp-pre.sql (segue o build).\n"); }
  run("prisma db push --skip-generate");
  // MLPB Japão: liga a segurança por linha no banco (idempotente). Se falhar, o site continua filtrando por cliente no código.
  try { run("prisma db execute --file prisma/jp-rls.sql --schema prisma/schema.prisma"); }
  catch { console.warn("\n⚠️  Não foi possível aplicar prisma/jp-rls.sql (segurança por linha do MLPB Japão).\n"); }
  try { run("prisma db execute --file prisma/post.sql --schema prisma/schema.prisma"); }
  catch { console.warn("\n⚠️  Não foi possível aplicar prisma/post.sql.\n"); }
  run("prisma db seed");
} else {
  console.warn("\n⚠️  Banco de dados não conectado (DATABASE_URL ausente). Conecte o Neon em Storage e faça Redeploy.\n");
}
run("next build");
