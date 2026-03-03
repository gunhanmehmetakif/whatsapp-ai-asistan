import { useState } from 'react';
import axios from 'axios';

const TestLogin = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('Gönderiliyor...');
    setIsError(false);

    try {
      console.log('🚀 Giriş denemesi:', { username, password });
      
      const response = await axios.post('http://localhost:3000/api/auth/login', {
        username,
        password
      });
      
      console.log('✅ Başarılı yanıt:', response.data);
      setMessage(`✅ Başarılı! Token: ${response.data.token?.substring(0, 20)}...`);
      setIsError(false);
      
    } catch (error) {
      console.error('❌ Hata detayı:', error);
      console.error('❌ Hata response:', error.response?.data);
      
      const errorMsg = error.response?.data?.error || error.message || 'Bilinmeyen hata';
      setMessage(`❌ Hata: ${errorMsg}`);
      setIsError(true);
    }
  };

  return (
    <div className="container mt-5">
      <div className="row justify-content-center">
        <div className="col-md-6">
          <div className="card">
            <div className="card-body">
              <h3 className="mb-4">🧪 Test Login Sayfası</h3>
              
              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label className="form-label">Kullanıcı Adı:</label>
                  <input
                    type="text"
                    className="form-control"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Kullanıcı adını girin"
                  />
                </div>
                
                <div className="mb-3">
                  <label className="form-label">Şifre:</label>
                  <input
                    type="password"
                    className="form-control"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Şifreyi girin"
                  />
                </div>
                
                <button type="submit" className="btn btn-primary w-100">
                  Giriş Yap
                </button>
              </form>
              
              {message && (
                <div className={`alert ${isError ? 'alert-danger' : 'alert-success'} mt-3`}>
                  {message}
                </div>
              )}
              
              <hr className="my-4" />
              
              <div className="bg-light p-3 rounded">
                <h5>📋 Test Adımları:</h5>
                <ol className="mb-0">
                  <li>Önce PostgreSQL'de bir kullanıcı oluşturun</li>
                  <li>Kullanıcı adı ve şifreyi yukarı girin</li>
                  <li>Console'u açın (F12)</li>
                  <li>"Giriş Yap" butonuna tıklayın</li>
                  <li>Console'da logları kontrol edin</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TestLogin;
