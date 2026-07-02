import axios from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase';

const getBaseUrl = () => {
    if (Platform.OS === 'web' && !__DEV__) {
        return "https://backend-fastapi-production.onrender.com";
    }

    const url = process.env.API_BASE_URL || Constants.expoConfig?.extra?.API_BASE_URL;

    if (!url) {
        throw new Error(
            'API_BASE_URL is not configured. Set it in your .env file or app.config.js extra fields.'
        );
    }

    return url.replace(/\/$/, '');
};

const API_BASE_URL = getBaseUrl();

const api = axios.create({
    baseURL: API_BASE_URL,
    timeout: 60000,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    },
});

api.interceptors.request.use(
    async (config) => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.access_token) {
                config.headers.Authorization = `Bearer ${session.access_token}`;
            } else {
                console.warn('No active session found. Request will be sent without auth token.');
            }
        } catch (error) {
            console.error('Failed to retrieve Supabase session:', error.message);
        }
        return config;
    },
    (error) => Promise.reject(error)
);

api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response) {
            const { status, data } = error.response;
            const serverMessage = data?.message || data?.detail || 'An unexpected server error occurred.';

            if (status === 401) {
                console.error(`[401] Unauthorized: ${serverMessage}. Your session may have expired — please log in again.`);
            } else if (status === 403) {
                console.error(`[403] Forbidden: ${serverMessage}. You do not have permission to perform this action.`);
            } else if (status === 404) {
                console.error(`[404] Not Found: The requested resource at '${error.config?.url}' does not exist.`);
            } else if (status === 409) {
                console.error(`[409] Conflict: ${serverMessage}`);
            } else if (status >= 500) {
                console.error(`[${status}] Server Error: ${serverMessage}. Please try again later.`);
            } else {
                console.error(`[${status}] API Error: ${serverMessage}`);
            }
        } else if (error.request) {
            console.error(`Network Error: No response received from the server. Check your internet connection or verify the backend is running at '${API_BASE_URL}'.`);
        } else {
            console.error(`Request Setup Error: ${error.message}`);
        }
        return Promise.reject(error);
    }
);

export default api;
