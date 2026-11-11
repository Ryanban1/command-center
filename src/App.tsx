import { useEffect, useState } from 'react';

export default function App() {
    const [version, setVersion] = useState('');

    useEffect(() => {
        window.api.getAppVersion().then(setVersion);
    }, []);

    return (
        <main>
            <h1>Command Center</h1>
            <p>App version: {version || 'loading...'}</p>
        </main>
    );
}