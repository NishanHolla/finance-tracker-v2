BEGIN;
ALTER TABLE public.users ADD COLUMN "tagsInitialized" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.tags ADD COLUMN "userId" INTEGER, ADD COLUMN kind TEXT NOT NULL DEFAULT 'SPENDING', ADD COLUMN color TEXT NOT NULL DEFAULT '#6366f1', ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE public.tags SET "userId"=(SELECT MIN(id) FROM public.users);
ALTER TABLE public.tags ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.tags ADD CONSTRAINT tags_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
DROP INDEX public.tags_name_key;
CREATE UNIQUE INDEX "tags_userId_name_key" ON public.tags("userId", name);
CREATE INDEX "tags_userId_idx" ON public.tags("userId");
CREATE TABLE public.transaction_tag_selections (
 "transactionId" INTEGER PRIMARY KEY,
 "tagId" INTEGER,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT tag_selection_transaction_fkey FOREIGN KEY ("transactionId") REFERENCES public.transactions(id) ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT tag_selection_tag_fkey FOREIGN KEY ("tagId") REFERENCES public.tags(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "transaction_tag_selections_tagId_idx" ON public.transaction_tag_selections("tagId");
CREATE TABLE public.narration_tag_rules (
 id SERIAL PRIMARY KEY,
 "userId" INTEGER NOT NULL,
 "tagId" INTEGER NOT NULL,
 phrase TEXT NOT NULL,
 "normalizedPhrase" TEXT NOT NULL,
 direction TEXT NOT NULL DEFAULT 'BOTH',
 enabled BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT narration_rule_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT narration_rule_tag_fkey FOREIGN KEY ("tagId") REFERENCES public.tags(id) ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT narration_rule_direction_check CHECK (direction IN ('BOTH','DEBIT','CREDIT')),
 CONSTRAINT narration_rule_phrase_check CHECK (length("normalizedPhrase") >= 3)
);
CREATE UNIQUE INDEX "narration_tag_rules_userId_normalizedPhrase_direction_key" ON public.narration_tag_rules("userId", "normalizedPhrase", direction);
CREATE INDEX "narration_tag_rules_userId_enabled_idx" ON public.narration_tag_rules("userId", enabled);
CREATE INDEX "narration_tag_rules_tagId_idx" ON public.narration_tag_rules("tagId");
COMMIT;
