// Espera única de recomendaciones (F8): guiada por el estado del backend y con tope de tiempo.
const mockGet = jest.fn();

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    create: () => ({
      get: (...args: unknown[]) => mockGet(...args),
      interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    }),
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

import { waitForTrainingRecommendations } from '../src/services/api';

const response = (data: unknown[], status: string | null, note: string | null = null) => ({
  data: { success: true, data, meta: status ? { recommendation_status: status, recommendation_note: note } : undefined },
});

const fast = { initialDelayMs: 1, maxDelayMs: 2 };

describe('waitForTrainingRecommendations', () => {
  beforeEach(() => mockGet.mockReset());

  it('devuelve ready en cuanto hay recomendaciones', async () => {
    mockGet
      .mockResolvedValueOnce(response([], 'pending'))
      .mockResolvedValueOnce(response([{ product_id: 1 }], 'ready'));
    const result = await waitForTrainingRecommendations(7, fast);
    expect(result.status).toBe('ready');
    expect(result.recommendations).toHaveLength(1);
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('con pending no acepta la lista anterior: espera a la nueva', async () => {
    mockGet
      .mockResolvedValueOnce(response([{ product_id: 1 }], 'pending'))
      .mockResolvedValueOnce(response([{ product_id: 2 }], 'ready', 'nota'));
    const result = await waitForTrainingRecommendations(7, fast);
    expect(result).toEqual({ recommendations: [{ product_id: 2 }], status: 'ready', note: 'nota' });
  });

  it('sesiones históricas sin estado: acepta la lista guardada', async () => {
    mockGet.mockResolvedValueOnce(response([{ product_id: 1 }], null));
    expect((await waitForTrainingRecommendations(7, fast)).status).toBe('ready');
  });

  it('se detiene sin esperar más cuando el backend informa none, con su nota', async () => {
    mockGet.mockResolvedValueOnce(response([], 'none', 'Sin evidencia suficiente'));
    const result = await waitForTrainingRecommendations(7, fast);
    expect(result).toEqual({ recommendations: [], status: 'none', note: 'Sin evidencia suficiente' });
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('devuelve pending al agotar la espera (para ofrecer "Actualizar")', async () => {
    mockGet.mockResolvedValue(response([], 'pending'));
    const result = await waitForTrainingRecommendations(7, { ...fast, maxWaitMs: 30 });
    expect(result.status).toBe('pending');
    expect(result.recommendations).toEqual([]);
  });

  it('un fallo de red puntual no corta la espera', async () => {
    mockGet
      .mockRejectedValueOnce({ status: 0, message: 'sin red' })
      .mockResolvedValueOnce(response([{ product_id: 2 }], 'ready'));
    const result = await waitForTrainingRecommendations(7, fast);
    expect(result.status).toBe('ready');
  });

  it('propaga 401 (sesión inválida) en lugar de seguir esperando', async () => {
    mockGet.mockRejectedValueOnce({ status: 401 });
    await expect(waitForTrainingRecommendations(7, fast)).rejects.toEqual({ status: 401 });
  });

  it('se puede cancelar', async () => {
    mockGet.mockResolvedValue(response([], 'pending'));
    const signal = { cancelled: false };
    const promise = waitForTrainingRecommendations(7, { ...fast, signal });
    signal.cancelled = true;
    const result = await promise;
    expect(result.status).toBe('pending');
  });
});
