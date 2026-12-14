import * as React from 'react';
import {
    closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors,
    type Announcements, type DragEndEvent, type Modifier,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowUpDown, GripVertical } from 'lucide-react';

interface Stop { id: string; name: string; clientName: string; hasLocation: boolean }

/** La fila solo sube y baja dentro de la lista; si no, la pantalla seguiría bajando en blanco. */
const insideList: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
    if (!draggingNodeRect || !containerNodeRect) return { ...transform, x: 0 };
    const top = containerNodeRect.top - draggingNodeRect.top;
    const bottom = containerNodeRect.bottom - draggingNodeRect.bottom;
    return { ...transform, x: 0, y: Math.min(Math.max(transform.y, top), bottom) };
};

function Row({ stop, number }: { stop: Stop; number: number }) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
        useSortable({ id: stop.id });
    return (
        <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
            className={`flex min-h-14 items-center gap-3 rounded-2xl border pl-3 motion-reduce:!transition-none ${isDragging
                ? 'relative z-10 border-sky-400 bg-sky-50 shadow-lg' : 'border-slate-200 bg-white'}`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-700 text-sm font-extrabold text-white">
                {number}
            </span>
            <span className="min-w-0 flex-1 py-2">
                <span className="block truncate text-[15px] font-bold text-slate-900">{stop.name}</span>
                <span className="block truncate text-[13px] text-slate-600">
                    {stop.clientName}{stop.hasLocation ? '' : ' · Falta ubicación'}
                </span>
            </span>
            {/* Solo el asa arrastra; el resto de la fila deja deslizar la pantalla. */}
            <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
                aria-label={`Mover ${stop.name}`}
                className="flex w-14 shrink-0 cursor-grab touch-none select-none items-center justify-center self-stretch rounded-r-2xl text-slate-500 focus-visible:outline-2 focus-visible:outline-sky-700 active:cursor-grabbing">
                <GripVertical className="h-6 w-6" aria-hidden="true" />
            </button>
        </li>
    );
}

export default function RouteOrderEditor({ date, stops, children }: {
    date: string; stops: Stop[]; children?: React.ReactNode;
}) {
    const [editing, setEditing] = React.useState(false);
    const [order, setOrder] = React.useState(stops);
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState('');
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const changed = order.some((stop, index) => stop.id !== stops[index]?.id);

    const name = (id: unknown) => order.find((stop) => stop.id === id)?.name ?? 'la parada';
    const position = (id: unknown) => order.findIndex((stop) => stop.id === id) + 1;
    const announcements: Announcements = {
        onDragStart: ({ active }) => `Moviendo ${name(active.id)}, posición ${position(active.id)}.`,
        onDragOver: ({ active, over }) => over ? `${name(active.id)} queda en la posición ${position(over.id)}.` : undefined,
        onDragEnd: ({ active, over }) => over ? `${name(active.id)} quedó en la posición ${position(over.id)}.` : undefined,
        onDragCancel: ({ active }) => `Se canceló el movimiento de ${name(active.id)}.`,
    };

    function dragEnd({ active, over }: DragEndEvent) {
        if (!over || active.id === over.id) return;
        setOrder((current) => arrayMove(current,
            current.findIndex((stop) => stop.id === active.id),
            current.findIndex((stop) => stop.id === over.id)));
    }

    function cancel() {
        setOrder(stops);
        setError('');
        setEditing(false);
    }

    async function save() {
        setSaving(true);
        setError('');
        try {
            const response = await fetch('/api/panel/route/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ date, order: order.map((stop) => stop.id) }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error ?? 'No se pudo cambiar el orden de las paradas.');
            window.location.assign(`/panel/ruta?date=${date}&ok=order`);
        } catch (failure) {
            setError(failure instanceof TypeError
                ? 'Sin conexión. El orden no se guardó; inténtalo cuando haya señal.'
                : (failure as Error).message);
            setSaving(false);
        }
    }

    if (!editing) {
        return (
            <>
                {stops.length > 1 && (
                    <button type="button" onClick={() => setEditing(true)}
                        className="panel-btn panel-btn-secondary mb-3 w-full gap-2 sm:w-auto">
                        <ArrowUpDown className="h-5 w-5 text-sky-700" aria-hidden="true" />
                        Reordenar paradas
                    </button>
                )}
                {children}
            </>
        );
    }

    return (
        <div>
            <p className="mb-3 text-sm text-slate-600">Arrastra cada parada desde la derecha hasta su lugar.</p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[insideList]}
                onDragEnd={dragEnd}
                accessibility={{
                    announcements,
                    screenReaderInstructions: {
                        draggable: 'Presiona espacio para tomar la parada, muévela con las flechas y presiona espacio para soltarla. Escape cancela.',
                    },
                }}>
                <SortableContext items={order.map((stop) => stop.id)} strategy={verticalListSortingStrategy}>
                    <ol className="space-y-2">
                        {order.map((stop, index) => <Row key={stop.id} stop={stop} number={index + 1} />)}
                    </ol>
                </SortableContext>
            </DndContext>
            <div className="sticky bottom-20 z-20 mt-3 rounded-2xl border border-slate-200 bg-white p-2 pr-[4.5rem] shadow-lg lg:bottom-4 lg:pr-2">
                {error && <p role="alert" className="px-2 pb-2 text-sm font-semibold text-red-700">{error}</p>}
                <div className="grid grid-cols-[auto_1fr] gap-2">
                    <button type="button" onClick={cancel} disabled={saving} className="panel-btn panel-btn-secondary">Cancelar</button>
                    <button type="button" onClick={() => void save()} disabled={saving || !changed} className="panel-btn panel-btn-primary">
                        {saving ? 'Guardando…' : 'Guardar orden'}
                    </button>
                </div>
            </div>
        </div>
    );
}
