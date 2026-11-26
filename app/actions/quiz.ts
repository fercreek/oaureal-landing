'use server';

import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import {
  calcularPerfilOndas,
  calcularIndicadoresDinamicos,
  identificarArquetipo,
  type ArchetypeId,
  type ArchetypeIndicators,
} from '@/lib/quiz-logic';
import { QUIZ_ORIGIN_OPTIONS } from '@/lib/constants';

export type QuizMeta = {
  origen?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
};

const ORIGIN_IDS = new Set<string>(QUIZ_ORIGIN_OPTIONS.map((o) => o.id));

function cleanMeta(meta?: QuizMeta): Record<string, string> {
  const out: Record<string, string> = {};
  if (!meta) return out;
  if (meta.origen && ORIGIN_IDS.has(meta.origen)) out.origen = meta.origen;
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const) {
    const v = meta[key];
    if (typeof v === 'string' && v.trim()) out[key] = v.trim().slice(0, 100);
  }
  return out;
}

export type SubmitQuizResult =
  | { ok: true; archetype: string; indicadores: ArchetypeIndicators }
  | { ok: false; error: string };

export async function submitQuiz(
  email: string,
  answers: Record<string, string>,
  meta?: QuizMeta
): Promise<SubmitQuizResult> {
  const trimmed = email?.trim();
  if (!trimmed || !trimmed.includes('@')) {
    return { ok: false, error: 'Email inválido' };
  }
  const keys = Object.keys(answers).sort();
  const required = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
  if (keys.length < 10 || required.some((k) => !(k in answers))) {
    return { ok: false, error: 'Faltan respuestas' };
  }
  const porcentajes = calcularPerfilOndas(answers);
  const archetype = identificarArquetipo(porcentajes) as ArchetypeId;
  const indicadores = calcularIndicadoresDinamicos(answers, archetype);
  await prisma.quizSubmission.create({
    data: {
      email: trimmed,
      // El origen y los UTM se guardan junto a las respuestas, pero no entran en el cálculo del resultado.
      answers: { ...answers, ...cleanMeta(meta) } as object,
      archetype,
    },
  });
  return { ok: true, archetype, indicadores };
}

export async function deleteQuizSubmission(id: string) {
  await requireAuth();
  await prisma.quizSubmission.delete({ where: { id } });
  revalidatePath('/admin/leads');
  revalidatePath('/admin/dashboard');
}
