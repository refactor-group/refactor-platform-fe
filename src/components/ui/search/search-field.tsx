"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type ReactNode,
  type Ref,
} from "react";
import { Search, X } from "lucide-react";

import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  COLLAPSE_FALLBACK_MS,
  afterBlur,
  afterEscape,
  finishCollapse,
  isInlineField,
  openField,
  reopenField,
  type SearchFieldState,
} from "@/lib/search-field-state";
import type { Option } from "@/types/option";

/** Where the field sits, which sets its open width and its overlay below md. */
export enum SearchFieldPlace {
  Header = "header",
  Page = "page",
}

const PLACE_CLASSES: Record<
  SearchFieldPlace,
  { width: string; overlay: string; inputHeight: string; inputText: string }
> = {
  [SearchFieldPlace.Header]: {
    width: "md:w-[340px] md:min-w-[160px] md:shrink",
    overlay:
      "absolute inset-0 z-10 flex items-center bg-background px-4 md:static md:block md:w-full md:bg-transparent md:px-0",
    inputHeight: "h-9",
    inputText: "text-item",
  },
  [SearchFieldPlace.Page]: {
    width: "md:w-[280px] md:min-w-[160px] md:shrink",
    overlay:
      "absolute inset-0 z-10 flex items-center bg-background md:static md:block md:w-full md:bg-transparent",
    inputHeight: "h-11 md:h-9",
    inputText: "text-base md:text-item",
  },
};

/** The collapsed button: 36px, or a 44px tap target on phones. */
export enum SearchButtonSize {
  Default = "default",
  Phone = "phone",
}

const BUTTON_SIZE_CLASSES: Record<SearchButtonSize, { root: string; button: string }> = {
  [SearchButtonSize.Default]: { root: "w-9", button: "" },
  [SearchButtonSize.Phone]: { root: "w-11", button: "h-11 w-11" },
};

export interface SearchRootProps {
  className: string;
  onKeyDown: KeyboardEventHandler;
  children: ReactNode;
}

export interface SearchInputProps {
  ref: Ref<HTMLInputElement>;
  value: string;
  onValueChange: (value: string) => void;
  onFocus: () => void;
  onClick: () => void;
  tabIndex: number | undefined;
  placeholder: string;
  className: string;
}

export interface SearchFieldHandle {
  focus(): void;
}

export interface SearchFieldProps {
  query: string;
  onQueryChange: (query: string) => void;
  state: SearchFieldState;
  onStateChange: (update: (current: SearchFieldState) => SearchFieldState) => void;
  buttonLabel: string;
  tooltip: ReactNode;
  placeholder: string;
  place: SearchFieldPlace;
  /** Wraps the field; the overlay classes and Escape handler go on its outer element. */
  renderRoot: (root: SearchRootProps) => ReactNode;
  renderInput: (input: SearchInputProps) => ReactNode;
  clearButtonKeyDown: Option<KeyboardEventHandler>;
  onInputFocus: () => void;
  onBlurOutside: (closeResults: boolean) => void;
  /** Marks the collapsed button when it hides a query. */
  queryDot: boolean;
  buttonSize: SearchButtonSize;
  className: string;
}

export const plainRoot = ({ className, onKeyDown, children }: SearchRootProps): ReactNode => (
  <div className={className} onKeyDown={onKeyDown}>
    {children}
  </div>
);

// The native cancel button would sit beside our own clear button.
export const plainInput = ({ onValueChange, placeholder, className, ...input }: SearchInputProps): ReactNode => (
  <input
    {...input}
    className={cn(
      className,
      "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
    )}
    type="search"
    placeholder={placeholder}
    aria-label={placeholder}
    onChange={(event) => onValueChange(event.target.value)}
  />
);

/**
 * A search button that expands into a field: an inline pill from md up, an
 * overlay below it. Escape clears, then collapses; focus returns to the button.
 */
export const SearchField = forwardRef<SearchFieldHandle, SearchFieldProps>(function SearchField(
  {
    query,
    onQueryChange,
    state,
    onStateChange,
    buttonLabel,
    tooltip,
    placeholder,
    place,
    renderRoot,
    renderInput,
    clearButtonKeyDown,
    onInputFocus,
    onBlurOutside,
    queryDot,
    buttonSize,
    className,
  },
  ref
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const classes = PLACE_CLASSES[place];
  const expanded = state.kind === "expanded";
  const collapsing = state.kind === "collapsing";

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  useEffect(() => {
    if (expanded) inputRef.current?.focus();
  }, [expanded]);

  useEffect(() => {
    if (state.kind === "collapsed" && state.returnFocus) buttonRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!collapsing) return;
    const timer = setTimeout(() => onStateChange(finishCollapse), COLLAPSE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [collapsing, onStateChange]);

  const clearQuery = () => {
    onQueryChange("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    const next = afterEscape(state, query !== "");
    if (next.clearQuery) clearQuery();
    else onStateChange(() => next.state);
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (rootRef.current?.contains(event.relatedTarget)) return;
    const hasQuery = query !== "";
    const inline = isInlineField();
    onStateChange((current) => afterBlur(current, hasQuery, inline).state);
    onBlurOutside(afterBlur(state, hasQuery, inline).closeResults);
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex shrink-0 justify-end transition-[width] duration-200 motion-reduce:transition-none md:relative",
        BUTTON_SIZE_CLASSES[buttonSize].root,
        // The pill gives up width before the rest of its row overflows.
        expanded && classes.width,
        // ease-spring front-loads the shrink so much that collapsing reads as a snap.
        collapsing ? "overflow-hidden ease-in-out" : "ease-spring",
        className
      )}
      onBlur={handleBlur}
      onTransitionEnd={(event) => {
        if (event.propertyName === "width" && event.target === event.currentTarget) {
          onStateChange(finishCollapse);
        }
      }}
    >
      {state.kind !== "collapsed" ? (
        renderRoot({
          className: classes.overlay,
          onKeyDown: handleKeyDown,
          children: (
            <div className="relative flex w-full min-w-0 items-center">
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground/60"
                aria-hidden
              />
              {renderInput({
                ref: inputRef,
                value: query,
                onValueChange: (value) => {
                  onQueryChange(value);
                  onStateChange(reopenField);
                },
                onFocus: () => {
                  onStateChange(reopenField);
                  onInputFocus();
                },
                onClick: () => collapsing && onStateChange(reopenField),
                tabIndex: collapsing ? -1 : undefined,
                placeholder,
                className: cn(
                  classes.inputHeight,
                  "w-full min-w-0 rounded-full border-0 bg-fill pl-9",
                  classes.inputText,
                  "transition-colors duration-150 hover:bg-fill-hover focus:bg-card",
                  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border",
                  query ? "pr-9" : "pr-3"
                ),
              })}
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Clear search"
                  // Safari doesn't focus a tapped button, so the input's blur would
                  // close the overlay before this click lands.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={clearQuery}
                  onKeyDown={clearButtonKeyDown.some ? clearButtonKeyDown.val : undefined}
                  className="absolute right-1 h-7 w-7 rounded-full text-muted-foreground/60 hover:bg-fill-hover hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ),
        })
      ) : (
        <OpenSearchButton
          ref={buttonRef}
          label={buttonLabel}
          tooltip={tooltip}
          dot={queryDot && query !== ""}
          className={BUTTON_SIZE_CLASSES[buttonSize].button}
          onClick={() => onStateChange(openField)}
        />
      )}
    </div>
  );
});

interface OpenSearchButtonProps {
  label: string;
  tooltip: ReactNode;
  dot: boolean;
  className: string;
  onClick: () => void;
}

const OpenSearchButton = forwardRef<HTMLButtonElement, OpenSearchButtonProps>(
  function OpenSearchButton({ label, tooltip, dot, className, onClick }, ref) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              ref={ref}
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label={label}
              onClick={onClick}
              className={cn(dot && "relative", className)}
            >
              <Search />
              {dot && (
                <span
                  aria-hidden
                  data-query-dot
                  className="absolute right-1 top-1 size-1.5 rounded-full bg-brand"
                />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="flex items-center gap-2">{tooltip}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
);
