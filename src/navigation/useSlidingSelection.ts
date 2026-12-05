import { useEffect, useMemo, useRef } from 'react';
import { PanResponder } from 'react-native';
import { cancelAnimation, useSharedValue, withSpring } from 'react-native-reanimated';
import { useMotionReduced } from '../motion/Motion';
import { MOTION } from '../motion/tokens';
import { selectionFeedback } from '../feedback/selection';
import { clampSelection, draggedSelection, isSelectionDrag } from './selectionDrag';

export function useSlidingSelection(index: number, count: number, width: number, onSelect: (index: number) => boolean | void) {
  const reduced = useMotionReduced(), position = useSharedValue(index);
  const latest = useRef({ index, count, width, onSelect, reduced });
  latest.current = { index, count, width, onSelect, reduced };
  const drag = useRef({ start: index, tick: index });
  const settle = (next: number) => { position.value = latest.current.reduced ? next : withSpring(next, MOTION.spring); };
  useEffect(() => { settle(index); return () => cancelAnimation(position); }, [index, reduced, position]);
  const commit = (next: number, feedback = true) => {
    const current = latest.current;
    if (current.onSelect(next) === false) { settle(current.index); return; }
    if (next !== current.index && feedback) selectionFeedback();
    settle(next);
  };
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, state) => latest.current.count > 1 && latest.current.width > 0 && isSelectionDrag(state.dx, state.dy, state.numberActiveTouches),
    onPanResponderGrant: () => { cancelAnimation(position); drag.current = { start: latest.current.index, tick: latest.current.index }; },
    onPanResponderMove: (_, state) => {
      const current = latest.current;
      if (current.width <= 0) return;
      position.value = clampSelection(drag.current.start + state.dx / current.width, current.count);
      const next = draggedSelection(drag.current.start, state.dx, current.width, current.count);
      if (next !== drag.current.tick) { drag.current.tick = next; selectionFeedback(); }
    },
    onPanResponderRelease: (_, state) => {
      const current = latest.current;
      const next = draggedSelection(drag.current.start, state.dx, current.width, current.count, state.vx);
      if (next === current.index) { settle(current.index); return; }
      commit(next, next !== drag.current.tick);
    },
    onPanResponderTerminationRequest: () => true,
    onPanResponderTerminate: () => settle(latest.current.index),
  }), [position]);
  return { position, panHandlers: responder.panHandlers, select: commit };
}
