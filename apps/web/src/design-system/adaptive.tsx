import { createContext, useContext, useEffect, useState } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

/**
 * Project-specific web adaptation of Google Material Design 3 Window Width Size Classes
 * (using CSS px as the web equivalent of M3 dp guidance):
 * - COMPACT: < 600px
 * - MEDIUM: 600px – 839px
 * - EXPANDED: 840px – 1199px
 * - LARGE: 1200px – 1599px
 * - EXTRA_LARGE: >= 1600px
 */
export type WindowWidthClass = 'COMPACT' | 'MEDIUM' | 'EXPANDED' | 'LARGE' | 'EXTRA_LARGE';

/**
 * Project-specific web adaptation of Google Material Design 3 Window Height Size Classes
 * (using CSS px as the web equivalent of M3 dp guidance):
 * - COMPACT_HEIGHT: < 480px
 * - MEDIUM_HEIGHT: 480px – 899px
 * - EXPANDED_HEIGHT: >= 900px
 */
export type WindowHeightClass = 'COMPACT_HEIGHT' | 'MEDIUM_HEIGHT' | 'EXPANDED_HEIGHT';

const WIDTH_QUERIES: ReadonlyArray<{ query: string; value: WindowWidthClass }> = [
  { query: '(min-width: 1600px)', value: 'EXTRA_LARGE' },
  { query: '(min-width: 1200px)', value: 'LARGE' },
  { query: '(min-width: 840px)', value: 'EXPANDED' },
  { query: '(min-width: 600px)', value: 'MEDIUM' },
];

const HEIGHT_QUERIES: ReadonlyArray<{ query: string; value: WindowHeightClass }> = [
  { query: '(min-height: 900px)', value: 'EXPANDED_HEIGHT' },
  { query: '(min-height: 480px)', value: 'MEDIUM_HEIGHT' },
];

function evaluateWidthClass(): WindowWidthClass {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'EXPANDED';
  }
  for (const item of WIDTH_QUERIES) {
    if (window.matchMedia(item.query).matches) {
      return item.value;
    }
  }
  return 'COMPACT';
}

function evaluateHeightClass(): WindowHeightClass {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'MEDIUM_HEIGHT';
  }
  for (const item of HEIGHT_QUERIES) {
    if (window.matchMedia(item.query).matches) {
      return item.value;
    }
  }
  return 'COMPACT_HEIGHT';
}

interface AdaptiveContextValue {
  widthClass: WindowWidthClass;
  heightClass: WindowHeightClass;
}

const AdaptiveContext = createContext<AdaptiveContextValue | null>(null);

function useMatchMediaSizeClasses(): AdaptiveContextValue {
  const [widthClass, setWidthClass] = useState<WindowWidthClass>(() => evaluateWidthClass());
  const [heightClass, setHeightClass] = useState<WindowHeightClass>(() => evaluateHeightClass());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const widthMqls = WIDTH_QUERIES.map((q) => window.matchMedia(q.query));
    const heightMqls = HEIGHT_QUERIES.map((q) => window.matchMedia(q.query));

    const handleWidthChange = () => {
      const next = evaluateWidthClass();
      setWidthClass((prev) => (prev === next ? prev : next));
    };

    const handleHeightChange = () => {
      const next = evaluateHeightClass();
      setHeightClass((prev) => (prev === next ? prev : next));
    };

    handleWidthChange();
    handleHeightChange();

    for (const mql of widthMqls) {
      mql.addEventListener('change', handleWidthChange);
    }
    for (const mql of heightMqls) {
      mql.addEventListener('change', handleHeightChange);
    }

    return () => {
      for (const mql of widthMqls) {
        mql.removeEventListener('change', handleWidthChange);
      }
      for (const mql of heightMqls) {
        mql.removeEventListener('change', handleHeightChange);
      }
    };
  }, []);

  return { widthClass, heightClass };
}

export interface AdaptiveProviderProps {
  children: ReactNode;
}

export function AdaptiveProvider({ children }: AdaptiveProviderProps) {
  const value = useMatchMediaSizeClasses();

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.dataset.widthClass = value.widthClass;
    document.documentElement.dataset.heightClass = value.heightClass;
  }, [value.widthClass, value.heightClass]);

  return <AdaptiveContext.Provider value={value}>{children}</AdaptiveContext.Provider>;
}

/**
 * Returns the active Material 3 WindowWidthClass.
 * Uses AdaptiveProvider context when available; falls back to boundary-only matchMedia listeners.
 */
export function useWindowSizeClass(): WindowWidthClass {
  const ctx = useContext(AdaptiveContext);
  const [localWidth, setLocalWidth] = useState<WindowWidthClass>(() =>
    ctx ? ctx.widthClass : evaluateWidthClass(),
  );

  useEffect(() => {
    if (ctx || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mqls = WIDTH_QUERIES.map((q) => window.matchMedia(q.query));
    const onChange = () => {
      const next = evaluateWidthClass();
      setLocalWidth((prev) => (prev === next ? prev : next));
    };
    onChange();
    for (const mql of mqls) {
      mql.addEventListener('change', onChange);
    }
    return () => {
      for (const mql of mqls) {
        mql.removeEventListener('change', onChange);
      }
    };
  }, [ctx]);

  return ctx ? ctx.widthClass : localWidth;
}

/**
 * Returns the active Material 3 WindowHeightClass.
 * Uses AdaptiveProvider context when available; falls back to boundary-only matchMedia listeners.
 */
export function useWindowHeightClass(): WindowHeightClass {
  const ctx = useContext(AdaptiveContext);
  const [localHeight, setLocalHeight] = useState<WindowHeightClass>(() =>
    ctx ? ctx.heightClass : evaluateHeightClass(),
  );

  useEffect(() => {
    if (ctx || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mqls = HEIGHT_QUERIES.map((q) => window.matchMedia(q.query));
    const onChange = () => {
      const next = evaluateHeightClass();
      setLocalHeight((prev) => (prev === next ? prev : next));
    };
    onChange();
    for (const mql of mqls) {
      mql.addEventListener('change', onChange);
    }
    return () => {
      for (const mql of mqls) {
        mql.removeEventListener('change', onChange);
      }
    };
  }, [ctx]);

  return ctx ? ctx.heightClass : localHeight;
}

type ContainerTag = 'div' | 'section' | 'main' | 'article';

export interface FluidContainerProps extends HTMLAttributes<HTMLElement> {
  as?: ContainerTag;
  reading?: boolean;
  children: ReactNode;
}

export function FluidContainer({
  as = 'div',
  reading = false,
  className = '',
  style,
  children,
  ...rest
}: FluidContainerProps) {
  const Component = as;
  const classes = `adaptive-page ${reading ? 'reading-content' : ''} ${className}`.trim();
  const mergedStyle: CSSProperties = {
    minInlineSize: 0,
    minBlockSize: 0,
    ...style,
  };

  return (
    <Component className={classes} style={mergedStyle} {...rest}>
      {children}
    </Component>
  );
}

export interface AdaptiveGridProps extends HTMLAttributes<HTMLDivElement> {
  minColumnWidth?: string;
  children: ReactNode;
}

export function AdaptiveGrid({
  minColumnWidth,
  className = '',
  style,
  children,
  ...rest
}: AdaptiveGridProps) {
  const mergedStyle: CSSProperties = {
    minInlineSize: 0,
    minBlockSize: 0,
    ...(minColumnWidth ? { ['--adaptive-grid-min' as string]: minColumnWidth } : {}),
    ...style,
  };

  return (
    <div className={`adaptive-grid ${className}`.trim()} style={mergedStyle} {...rest}>
      {children}
    </div>
  );
}

type PaneTag = 'div' | 'section' | 'aside' | 'main';

export interface AdaptivePaneProps extends HTMLAttributes<HTMLElement> {
  as?: PaneTag;
  containerName?: 'pane' | 'workspace';
  children: ReactNode;
}

export function AdaptivePane({
  as = 'div',
  containerName = 'pane',
  className = '',
  style,
  children,
  ...rest
}: AdaptivePaneProps) {
  const Component = as;
  const mergedStyle: CSSProperties = {
    minInlineSize: 0,
    minBlockSize: 0,
    containerType: 'inline-size',
    containerName,
    ...style,
  };

  return (
    <Component className={`adaptive-pane ${className}`.trim()} style={mergedStyle} {...rest}>
      {children}
    </Component>
  );
}
