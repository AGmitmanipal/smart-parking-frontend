import { supabase } from './supabase';

/**
 * Maps Supabase auth error messages to user-friendly messages.
 */
const getErrorMessage = (error) => {
    if (!error) return null;
    const msg = error?.message?.toLowerCase() || '';

    console.log('🔑 Auth Error Logged:', error);

    if (msg.includes('invalid login credentials') || msg.includes('invalid email or password')) {
        return 'Incorrect email or password. Please try again.';
    }
    if (msg.includes('email not confirmed')) {
        return 'Please verify your email before logging in. Check your inbox!';
    }
    if (msg.includes('user already registered') || msg.includes('already been registered')) {
        return 'This email is already in use. Please log in instead.';
    }
    if (msg.includes('password should be at least')) {
        return 'Password should be at least 6 characters.';
    }
    if (msg.includes('network') || msg.includes('fetch')) {
        return 'Network error. Please check your internet connection and try again.';
    }
    if (msg.includes('rate limit') || msg.includes('too many')) {
        return 'Too many attempts. Please try again later.';
    }

    return error?.message || 'An unexpected error occurred.';
};

/**
 * data validation helper
 */
export const validateForm = (email, password, confirmPassword = null, isSignup = false) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
        return { valid: false, error: 'Please enter a valid email address.' };
    }
    if (!password || password.length < 6) {
        return { valid: false, error: 'Password must be at least 6 characters long.' };
    }
    if (isSignup && password !== confirmPassword) {
        return { valid: false, error: 'Passwords do not match.' };
    }
    return { valid: true, error: null };
};

export const login = async (email, password) => {
    console.log(`📡 Attempting login for: ${email}`);
    try {
        const { data, error } = await supabase.auth.signInWithPassword({ 
            email, 
            password 
        });
        
        if (error) {
            console.error('❌ Login failed:', error.message);
            return { user: null, error: getErrorMessage(error) };
        }
        
        console.log('✅ Login successful:', data.user.email);
        return { user: data.user, error: null };
    } catch (error) {
        console.error('💥 Unexpected login error:', error);
        return { user: null, error: getErrorMessage(error) };
    }
};

export const signup = async (email, password, vehiclePlate = null) => {
    try {
        const { data, error } = await supabase.auth.signUp({ 
            email, 
            password,
            options: {
                emailRedirectTo: 'https://smart-parking.expo.app',
                data: {
                    vehicle_plate: vehiclePlate?.trim() || null,
                },
            }
        });
        
        if (error) {
            console.error('Signup failed:', error.message);
            return { user: null, error: getErrorMessage(error) };
        }
        
        return { user: data.user, error: null };
    } catch (error) {
        console.error('Unexpected signup error:', error);
        return { user: null, error: getErrorMessage(error) };
    }
};

export const logout = async () => {
    console.log('📡 Logging out...');
    try {
        const { error } = await supabase.auth.signOut();
        if (error) return { error: getErrorMessage(error) };
        console.log('✅ Logged out successfully');
        return { error: null };
    } catch (error) {
        console.error('💥 Logout error:', error);
        return { error: getErrorMessage(error) };
    }
};
