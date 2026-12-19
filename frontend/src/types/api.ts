// TypeScript shapes mirroring the backend's actual JSON responses (server/src/routes/*)

export interface DashboardMetrics {
  activeApiKeys: number;
  totalRequests: number;
  monthlyBill: number;
  quotaUsed: number;
  quotaLimit: number;
}

export interface AnalyticsTimelinePoint {
  date: string;
  count: number;
}

export interface AnalyticsData {
  topEndpoints: Record<string, number>;
  successRequests: number;
  failureRequests: number;
  timeline: AnalyticsTimelinePoint[];
}

export interface Invoice {
  id: number;
  totalRequests: number;
  amountDue: number;
  status: string;
  generatedAt: string;
}

export interface ApiKey {
  id: number;
  apiKey: string;
  name: string;
  active: boolean;
  createdAt: string;
}

export interface LoginResponse {
  token: string;
  expiresInHours: number;
  companyName: string;
}

export interface RegisterResponse {
  message: string;
  apiKey: string;
}

export interface Profile {
  username: string;
  email: string;
  companyName: string;
  tenantId: number;
  roles: string[];
}

// Shape returned by GlobalExceptionHandler and Spring Security's own 401/403/validation responses
export interface ApiErrorBody {
  error?: string;
  message?: string;
}

export interface UsageRecord {
  id: number;
  endpoint: string;
  method: string;
  statusCode: number;
  requestTime: string;
}

export interface UsagePage {
  items: UsageRecord[];
  nextCursor: number | null;
}
