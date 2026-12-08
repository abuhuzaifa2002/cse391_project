import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setUser } from '../api';
import { User } from '../types';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const nav = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const u = await api<User>('/login', { method: 'POST', body: { username, password } });
      setUser(u);
      nav(u.role === 'admin' ? '/admin' : '/kitchen');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="login">
      <form className="panel" onSubmit={submit}>
        <h1>Staff login</h1>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" type="submit">Log in</button>
      </form>
    </div>
  );
}
