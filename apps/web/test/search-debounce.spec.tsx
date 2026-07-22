import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SEARCH_DEBOUNCE_MS,
  useDebouncedSearchValue,
  useFirstPageOnDebouncedChange,
} from '@web/lib/search';

function SearchHarness({ onSearch }: Readonly<{ onSearch(value: string): void }>) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);

  useEffect(() => onSearch(debouncedSearch), [debouncedSearch, onSearch]);

  return (
    <>
      <label>
        Search
        <input onChange={(event) => setSearchInput(event.target.value)} value={searchInput} />
      </label>
      <output data-testid="debounced-search">{debouncedSearch}</output>
    </>
  );
}

function PaginationHarness() {
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(3);
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);

  return (
    <>
      <label>
        Paged search
        <input onChange={(event) => setSearchInput(event.target.value)} value={searchInput} />
      </label>
      <output data-testid="query-page">{queryPage}</output>
    </>
  );
}

describe('search debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps raw input responsive and emits only the final value after 300ms in Strict Mode', () => {
    const onSearch = vi.fn();
    render(
      <StrictMode>
        <SearchHarness onSearch={onSearch} />
      </StrictMode>,
    );
    onSearch.mockClear();
    const input = screen.getByLabelText('Search');

    fireEvent.change(input, { target: { value: 'd' } });
    fireEvent.change(input, { target: { value: 'dr' } });
    fireEvent.change(input, { target: { value: 'drone' } });

    expect(input).toHaveValue('drone');
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1));
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('drone');
  });

  it('cancels superseded timers, cleans up on unmount, and clears immediately', () => {
    const onSearch = vi.fn();
    const view = render(<SearchHarness onSearch={onSearch} />);
    onSearch.mockClear();
    const input = screen.getByLabelText('Search');

    fireEvent.change(input, { target: { value: 'old' } });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.change(input, { target: { value: 'latest' } });
    act(() => vi.advanceTimersByTime(100));
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(onSearch).toHaveBeenLastCalledWith('latest');

    onSearch.mockClear();
    fireEvent.change(input, { target: { value: '' } });
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('');

    onSearch.mockClear();
    fireEvent.change(input, { target: { value: 'unmounted' } });
    view.unmount();
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('resets pagination only when the debounced value changes', () => {
    render(<PaginationHarness />);
    const input = screen.getByLabelText('Paged search');

    fireEvent.change(input, { target: { value: 'pilot' } });
    expect(input).toHaveValue('pilot');
    expect(screen.getByTestId('query-page')).toHaveTextContent('3');

    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(screen.getByTestId('query-page')).toHaveTextContent('1');
  });
});
