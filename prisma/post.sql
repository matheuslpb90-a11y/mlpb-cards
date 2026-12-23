-- Índices extras aplicados depois do prisma db push (idempotente).
-- Jogos do grupo: no máximo uma rodada ativa por grupo (o agendador roda em paralelo a cada mensagem).
CREATE UNIQUE INDEX IF NOT EXISTS "GameRound_activeKey_key" ON "GameRound" ("activeKey");
