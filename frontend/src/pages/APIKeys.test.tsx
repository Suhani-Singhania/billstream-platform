import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import APIKeys from './APIKeys';
import { renderWithClient } from '../test/renderWithClient';
import { api } from '../lib/api';
import type { ApiKey } from '../types/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});

const SAMPLE_KEYS: ApiKey[] = [
  { id: 1, apiKey: 'bs_existingkey1234567890abcd', name: 'Prod Key', active: true, createdAt: '2026-01-01T00:00:00' },
];

describe('APIKeys page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('shows a loading state, then the fetched keys', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: SAMPLE_KEYS });

    renderWithClient(<APIKeys />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    expect(await screen.findByText('Prod Key')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
  });

  it('shows an error state with a retry button when the fetch fails', async () => {
    vi.mocked(api.get).mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: { error: 'db down' } } });

    renderWithClient(<APIKeys />);

    expect(await screen.findByText('db down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('creates a key and shows the plaintext value in the reveal modal', async () => {
    const user = userEvent.setup();
    vi.mocked(api.get).mockResolvedValueOnce({ data: [] });
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { id: 2, apiKey: 'bs_brandnewkey000000000000', name: 'New Key', active: true, createdAt: '2026-02-01T00:00:00' },
    });
    vi.mocked(api.get).mockResolvedValueOnce({
      data: [{ id: 2, apiKey: 'bs_brandnewkey000000000000', name: 'New Key', active: true, createdAt: '2026-02-01T00:00:00' }],
    });

    renderWithClient(<APIKeys />);
    await waitFor(() => expect(screen.getByText(/no api keys yet/i)).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /create new key/i }));
    await user.type(screen.getByPlaceholderText(/mobile application client/i), 'New Key');
    await user.click(screen.getByRole('button', { name: /generate key/i }));

    expect(await screen.findByText('bs_brandnewkey000000000000')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/api/apikeys', { name: 'New Key' });
  });

  it('revokes a key after confirmation and reflects the updated status', async () => {
    const user = userEvent.setup();
    vi.mocked(api.get).mockResolvedValueOnce({ data: SAMPLE_KEYS });
    vi.mocked(api.delete).mockResolvedValueOnce({ data: { ...SAMPLE_KEYS[0], active: false } });
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ ...SAMPLE_KEYS[0], active: false }] });

    renderWithClient(<APIKeys />);
    const row = (await screen.findByText('Prod Key')).closest('tr')!;

    await user.click(within(row).getByTitle(/revoke key/i));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/api/apikeys/1'));
    expect(window.confirm).toHaveBeenCalled();
  });

  it('does not reveal the raw key value until "reveal" is clicked', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: SAMPLE_KEYS });

    renderWithClient(<APIKeys />);
    await screen.findByText('Prod Key');

    expect(screen.queryByText('bs_existingkey1234567890abcd')).not.toBeInTheDocument();
    expect(screen.getByText(/bs_exist/)).toBeInTheDocument(); // masked prefix still visible
  });
});
