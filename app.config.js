import 'dotenv/config';

export default {
    "expo": {
        "owner": "anilmitmanipal",
        "name": "Smart Parking",
        "platforms": [
            "ios",
            "android",
            "web"
        ],
        "slug": "smart-parking",
        "version": "1.0.0",
        "orientation": "portrait",
        "icon": "./assets/icon.png",
        "userInterfaceStyle": "light",
        "updates": {
            "url": "https://u.expo.dev/1ce69022-8b2a-4050-96ce-e23c9dc3a0bf"
        },
        "runtimeVersion": {
            "policy": "appVersion"
        },
        "newArchEnabled": true,
        "jsEngine": "hermes",
        "splash": {
            "image": "./assets/splash-icon.png",
            "resizeMode": "contain",
            "backgroundColor": "#ffffff"
        },
        "ios": {
            "supportsTablet": true,
            "bundleIdentifier": "com.smartparking.app",
            "config": {
                "usesNonExemptEncryption": false
            }
        },
        "android": {
            "package": "com.smartparking.app",
            "adaptiveIcon": {
                "foregroundImage": "./assets/adaptive-icon.png",
                "backgroundColor": "#ffffff"
            },
            "config": {}
        },
        "web": {
            "favicon": "./assets/favicon.png",
            "bundler": "metro",
            "output": "single"
        },
        "extra": {
            "eas": {
                "projectId": "1ce69022-8b2a-4050-96ce-e23c9dc3a0bf"
            },

            "SUPABASE_URL": process.env.SUPABASE_URL,
            "SUPABASE_ANON_KEY": process.env.SUPABASE_ANON_KEY,
            "API_BASE_URL": process.env.API_BASE_URL || "https://backend-fastapi-production.onrender.com",
            "MAPBOX_ACCESS_TOKEN": process.env.MAPBOX_ACCESS_TOKEN
        },
        "plugins": [
            [
                "expo-location",
                {
                    "locationAlwaysAndWhenInUsePermission": "Allow $(PRODUCT_NAME) to use your location to detect when you are inside a parking zone.",
                    "locationAlwaysPermission": "Allow $(PRODUCT_NAME) to use your location to detect when you are inside a parking zone.",
                    "locationWhenInUsePermission": "Allow $(PRODUCT_NAME) to use your location to detect when you are inside a parking zone.",
                    "isAndroidBackgroundLocationEnabled": false,
                    "isAndroidForegroundServiceEnabled": true
                }
            ],
            "@react-native-community/datetimepicker",
            [
                "@rnmapbox/maps",
                {
                    "rnmapbox": {
                        "useV11": true
                    },
                    "downloadToken": process.env.MAPBOX_ACCESS_TOKEN
                }
            ]
        ]
    }
};
