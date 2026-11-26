'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Trash2, Pencil, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getCurrentStudent } from '@/lib/directus';
import type { DreamBoardItem } from '@/types';
import { useLocale } from '@/components/LocaleProvider';
import { BOARD_RATIO } from '@/lib/dreamboard';

type Corner = 'se' | 'sw' | 'ne' | 'nw';
type DragType = 'move' | `resize-${Corner}`;

interface DragState {
  itemId: string;
  type: DragType;
  pointerId: number;
  startMouseX: number;
  startMouseY: number;
  startX: number;
  startY: number;
  startW: number;
  startH: number;
}

const MIN_SIZE = 5; // % of board width

export default function DreamBoardPage() {
  const { t, plural } = useLocale();
  const [items, setItems] = useState<DreamBoardItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const itemsRef = useRef<DreamBoardItem[]>([]);
  itemsRef.current = items;
  // Natural height/width of each photo, learned when it loads — resizing keeps these proportions
  const ratios = useRef<Record<string, number>>({});
  const router = useRouter();

  useEffect(() => {
    const load = async () => {
      const student = await getCurrentStudent();
      if (!student) { router.push('/login'); return; }
      const res = await fetch(
        `/api/directus/items/dream_board_items?filter[student_id][_eq]=${student.id}&filter[on_board][_eq]=true&sort[]=z_index`
      );
      const json = await res.json();
      setItems(json.data ?? []);
      setIsLoading(false);
    };
    load();
  }, [router]);

  const saveItem = useCallback(async (item: DreamBoardItem) => {
    const round = (n: number) => Math.round(n * 100) / 100;
    try {
      const res = await fetch(`/api/directus/items/dream_board_items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x: round(item.x), y: round(item.y), width: round(item.width), height: round(item.height), z_index: item.z_index }),
      });
      setSaveError(!res.ok);
    } catch {
      setSaveError(true);
    }
  }, []);

  // Pointer events work for mouse, finger and pen alike
  const startDrag = (e: React.PointerEvent, itemId: string, type: DragType) => {
    if (!isEditing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const maxZ = Math.max(0, ...items.map(i => i.z_index));
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, z_index: maxZ + 1 } : i));
    drag.current = {
      itemId, type, pointerId: e.pointerId,
      startMouseX: e.clientX, startMouseY: e.clientY,
      startX: item.x, startY: item.y, startW: item.width, startH: item.height,
    };
  };

  const onPointerMove = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId || !boardRef.current) return;
    e.preventDefault();
    const bw = boardRef.current.offsetWidth;
    const bh = boardRef.current.offsetHeight;
    const dx = ((e.clientX - d.startMouseX) / bw) * 100;
    const dy = ((e.clientY - d.startMouseY) / bh) * 100;
    const { itemId, type, startX, startY, startW, startH } = d;

    setItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      if (type === 'move') {
        return {
          ...item,
          x: Math.max(0, Math.min(100 - item.width, startX + dx)),
          y: Math.max(0, Math.min(100 - item.height, startY + dy)),
        };
      }
      // Resize from a corner, keeping the photo's proportions (so it can never get squashed)
      const corner = type.slice(7) as Corner;
      const ratio = ratios.current[itemId] ?? (startH * bh) / (startW * bw);
      const grow = corner === 'se' || corner === 'ne' ? dx : -dx;
      const maxW = corner === 'se' || corner === 'ne' ? 100 - startX : startX + startW;
      const width = Math.max(MIN_SIZE, Math.min(maxW, startW + grow));
      const height = (width * bw * ratio) / bh;
      return {
        ...item,
        width,
        height,
        x: corner === 'sw' || corner === 'nw' ? startX + startW - width : startX,
        y: Math.max(0, corner === 'ne' || corner === 'nw' ? startY + startH - height : startY),
      };
    }));
  }, []);

  const onPointerUp = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const item = itemsRef.current.find(i => i.id === d.itemId);
    if (item) saveItem(item); // also saves the raised z-index after a plain tap
  }, [saveItem]);

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  const removeFromBoard = async (id: string) => {
    await fetch(`/api/directus/items/dream_board_items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on_board: false }),
    });
    setItems(prev => prev.filter(i => i.id !== id));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-400" />
      </div>
    );
  }

  return (
    <div className="bg-gray-950 min-h-screen">
      <div className="sticky top-0 z-[1000] flex flex-wrap items-center gap-3 px-4 py-3 bg-gray-900/95 backdrop-blur border-b border-gray-800">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="text-white hover:bg-gray-800">
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('Zpět', 'Back')}
        </Button>
        <h1 className="text-white font-semibold">{t('Nástěnka snů', 'Dream board')}</h1>
        <span className="text-gray-400 text-sm">{items.length} {plural(items.length, ['obrázek', 'obrázky', 'obrázků'], ['picture', 'pictures'])}</span>
        <div className="ml-auto">
          {isEditing ? (
            <Button
              size="sm"
              onClick={() => setIsEditing(false)}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              <Check className="h-4 w-4 mr-2" />
              {t('Hotovo', 'Done')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsEditing(true)}
              className="border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
            >
              <Pencil className="h-4 w-4 mr-2" />
              {t('Upravit nástěnku', 'Edit board')}
            </Button>
          )}
        </div>
      </div>

      {isEditing && (
        <div className="bg-blue-900/40 border-b border-blue-700/50 px-4 py-2 text-blue-300 text-sm text-center">
          {t(
            'Režim úprav — obrázek přesuneš tažením (myší i prstem), velikost změníš tažením za bílé kolečko v rohu a koš ho z nástěnky odebere.',
            'Edit mode — drag a picture to move it (mouse or finger), drag a white corner dot to resize it, and use the bin to remove it from the board.',
          )}
        </div>
      )}
      {saveError && (
        <div className="bg-amber-900/50 border-b border-amber-700/50 px-4 py-2 text-amber-200 text-sm text-center">
          {t('Změnu se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.', 'The change could not be saved. Check your connection and try again.')}
        </div>
      )}

      <div
        ref={boardRef}
        className="relative w-full select-none overflow-hidden"
        style={{ aspectRatio: `1 / ${BOARD_RATIO}`, background: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)' }}
      >
        {items.length === 0 && (
          <div className="absolute inset-0 flex items-start justify-center pt-32 pointer-events-none">
            <div className="text-center text-gray-500">
              <div className="text-6xl mb-4">✨</div>
              <p className="text-xl font-light">{t('Nástěnka je prázdná', 'The board is empty')}</p>
              <p className="text-sm mt-2">{t('Přidejte obrázky ze svých snů na stránce Sny', 'Add pictures from your dreams on the Dreams page')}</p>
            </div>
          </div>
        )}

        {items.map(item => (
          <div
            key={item.id}
            className={`absolute ${isEditing ? 'cursor-move ring-1 ring-white/30' : ''}`}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: `${item.width}%`,
              height: `${item.height}%`,
              zIndex: item.z_index,
              touchAction: isEditing ? 'none' : undefined, // let a finger drag instead of scrolling the page
            }}
            onPointerDown={isEditing ? (e) => startDrag(e, item.id, 'move') : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/asset/${item.file_id}?width=1200&quality=80&format=webp`}
              alt=""
              className="w-full h-full object-cover shadow-2xl"
              draggable={false}
              loading={item.y < 35 ? 'eager' : 'lazy'}
              decoding="async"
              style={{ display: 'block' }}
              onLoad={e => {
                const img = e.currentTarget;
                if (img.naturalWidth) ratios.current[item.id] = img.naturalHeight / img.naturalWidth;
              }}
            />

            {isEditing && (
              <>
                <button
                  className="absolute top-1 right-1 p-2 bg-black/70 rounded text-white hover:bg-black/90"
                  style={{ touchAction: 'manipulation' }}
                  onPointerDown={e => e.stopPropagation()}
                  onClick={() => removeFromBoard(item.id)}
                  title={t('Odebrat z nástěnky', 'Remove from board')}
                  aria-label={t('Odebrat z nástěnky', 'Remove from board')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>

                {(['se', 'sw', 'ne', 'nw'] as const).map(corner => (
                  <div
                    key={corner}
                    className={`absolute h-5 w-5 rounded-full border-2 border-blue-500 bg-white shadow
                      ${corner === 'se' ? '-bottom-2 -right-2 cursor-se-resize' : ''}
                      ${corner === 'sw' ? '-bottom-2 -left-2 cursor-sw-resize' : ''}
                      ${corner === 'ne' ? '-top-2 -right-2 cursor-ne-resize' : ''}
                      ${corner === 'nw' ? '-top-2 -left-2 cursor-nw-resize' : ''}
                    `}
                    style={{ touchAction: 'none' }}
                    onPointerDown={e => startDrag(e, item.id, `resize-${corner}`)}
                  />
                ))}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
