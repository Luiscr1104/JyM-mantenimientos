import * as React from 'react';
import { EXIT_STEPS, getCompletionIssue, markAllDone, tasksForTypes, type VisitChecklistKey, type WorkChecklist } from '@/lib/visit-work';
import type { WorkType } from '@/lib/visit-types';

interface Props {
    propertyName: string;
    workTypes: WorkType[];
    checklist: WorkChecklist;
    pendingReason: string;
    pumpRunning: boolean;
    busy: boolean;
    error: string;
    onChange: (checklist: WorkChecklist, pendingReason: string) => void;
    onConfirm: (leftTime: string) => void;
    onClose: () => void;
}

export default function CloseVisitSheet({
    propertyName, workTypes, checklist, pendingReason, pumpRunning, busy, error, onChange, onConfirm, onClose,
}: Props) {
    const tasks = tasksForTypes(workTypes);
    // La lista se fija al abrir para que una casilla marcada no desaparezca de golpe.
    const [shown] = React.useState(() => new Set<VisitChecklistKey>(
        [...tasks, ...EXIT_STEPS].filter(({ key }) => !checklist[key]).map(({ key }) => key)));
    const [leftTime, setLeftTime] = React.useState('');
    const missingTasks = tasks.filter(({ key }) => !checklist[key]);
    const issue = getCompletionIssue(checklist, pendingReason, false, workTypes);
    const items = [...tasks, ...EXIT_STEPS].filter(({ key }) => shown.has(key));

    return (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 sm:items-center"
            role="dialog" aria-modal="true" aria-labelledby="close-visit-title">
            <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl">
                <div className="flex items-start justify-between gap-3">
                    <h2 id="close-visit-title" className="text-lg font-extrabold text-slate-900">Cerrar {propertyName}</h2>
                    <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm font-bold text-slate-600">Volver</button>
                </div>
                {items.length > 0 ? <>
                    <button type="button" disabled={busy}
                        onClick={() => onChange(markAllDone(checklist, workTypes), pendingReason)}
                        className="panel-btn mt-3 w-full border border-sky-300 bg-sky-50 text-sky-800">
                        Todo hecho
                    </button>
                    <p className="mt-2 text-xs text-slate-500">Deja sin marcar solo lo que no se hizo.</p>
                    <div className="mt-3 space-y-2">
                        {items.map(({ key, label }) => (
                            <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-800">
                                <input type="checkbox" checked={checklist[key]} disabled={busy}
                                    onChange={() => onChange({ ...checklist, [key]: !checklist[key] }, pendingReason)}
                                    className="h-6 w-6 shrink-0 accent-sky-700" />
                                {label}
                            </label>
                        ))}
                    </div>
                </> : <p className="mt-3 text-sm font-semibold text-emerald-800">Todos los pasos están marcados.</p>}
                {missingTasks.length > 0 && (
                    <label className="mt-3 block text-sm font-bold text-slate-800">
                        ¿Por qué quedó pendiente?
                        <textarea value={pendingReason} rows={2} disabled={busy}
                            onChange={(event) => onChange(checklist, event.target.value)}
                            className="mt-1 w-full rounded-xl border border-amber-300 p-3 text-sm font-normal" />
                    </label>
                )}
                <label className="mt-3 flex items-center justify-between gap-3 text-sm font-semibold text-slate-700">
                    Hora de salida (vacío = ahora)
                    <input type="time" value={leftTime} disabled={busy} onChange={(event) => setLeftTime(event.target.value)}
                        className="h-11 rounded-xl border border-slate-300 px-3" />
                </label>
                {(error || issue) && <p role="alert" className="mt-3 text-sm font-semibold text-amber-800">{error || issue}</p>}
                <button type="button" disabled={busy || Boolean(issue)} onClick={() => onConfirm(leftTime)}
                    className="panel-btn panel-btn-main mt-4 w-full bg-emerald-700 text-white hover:bg-emerald-800">
                    {busy ? 'Registrando…' : pumpRunning ? 'Detener bomba y cerrar' : 'Confirmar salida'}
                </button>
            </div>
        </div>
    );
}
