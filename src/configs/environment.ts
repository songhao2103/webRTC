console.log("MODE:", import.meta.env.MODE);
console.log("API:", import.meta.env.VITE_API_URL);
console.log("SIGNALR:", import.meta.env.VITE_SIGNALR_URL);
console.log("ALL ENV:", import.meta.env);

const environment = {
  apiUrl: import.meta.env.VITE_API_URL,
  signalRUrl: import.meta.env.VITE_SIGNALR_URL,
  isProduction: import.meta.env.PROD,
  isDevelopment: import.meta.env.DEV,
} as const;

export default environment;
