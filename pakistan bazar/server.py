
import hashlib, hmac, json, re, secrets, sqlite3
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

FOLDER = Path(__file__).resolve().parent
DATABASE = FOLDER / 'bazar.sqlite'
ALLOWED = {'.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico'}
PRODUCTS = {
    'health': ('Health and Personal Care Pack', 850),
    'clothing': ('Clothing Brands Item', 1850),
    'furniture': ('Furniture Study Table', 12500),
    'beauty': ('Beauty Picks Makeup Set', 2200),
    'pet-care': ('Pet Care Pack', 1200),
    'toys': ('New Arrival Toy', 950),
    'fashion': ('Fashion Trend Item', 2750),
    'home-essentials': ('Home Essentials Set', 1600),
}
sessions = {} 


def query(sql, values=()):
    con = sqlite3.connect(DATABASE)
    try:
        with con:
            cur = con.execute(sql, values)
            return cur.fetchall(), cur.lastrowid
    finally:
        con.close()


def create_tables():
    query('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, '
          'salt BLOB, password BLOB, created TEXT DEFAULT CURRENT_TIMESTAMP)')
    query('CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, name TEXT, phone TEXT, address TEXT, '
          'payment TEXT, txn TEXT, items TEXT, discount INTEGER, total INTEGER, created TEXT DEFAULT CURRENT_TIMESTAMP)')
    query('CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, name TEXT, email TEXT, comment TEXT, '
          'created TEXT DEFAULT CURRENT_TIMESTAMP)')


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 200_000)


def field(data, key, limit=200):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f'Please check the {key} field.')
    return value.strip()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FOLDER), **kwargs)

    def reply(self, data, code=200, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        if cookie:
            self.send_header('Set-Cookie', cookie + '; Path=/; HttpOnly; SameSite=Lax')
        self.end_headers()
        self.wfile.write(body)

    def token(self):
        cookie = SimpleCookie(self.headers.get('Cookie', ''))
        return cookie['session'].value if 'session' in cookie else ''

    def send_head(self):
        path = urlsplit(self.path).path
        if path == '/':
            self.path = path = '/homepage.html'
        if Path(unquote(path)).suffix.lower() not in ALLOWED:
            self.send_error(404)
            return None
        return super().send_head()

    def do_GET(self):
        if self.path == '/api/me':
            return self.reply({'name': sessions.get(self.token())})
        super().do_GET()

    def do_POST(self):
        try:
            if not self.headers.get('Content-Type', '').startswith('application/json'):
                raise ValueError('Bad request')
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 20000:
                raise ValueError('Bad request')
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError('Bad request')

            if self.path == '/api/signup':
                name, email = field(data, 'name', 100), field(data, 'email').lower()
                password = field(data, 'password', 100)
                if len(password) < 8:
                    raise ValueError('Password must be at least 8 characters.')
                salt = secrets.token_bytes(16)
                try:
                    query('INSERT INTO users (name, email, salt, password) VALUES (?,?,?,?)',
                          (name, email, salt, hash_password(password, salt)))
                except sqlite3.IntegrityError:
                    raise ValueError('This email already has an account.')
                return self.reply({'ok': True})

            if self.path == '/api/login':
                email, password = field(data, 'email').lower(), field(data, 'password', 100)
                rows, _ = query('SELECT name, salt, password FROM users WHERE email = ?', (email,))
                if not rows or not hmac.compare_digest(rows[0][2], hash_password(password, rows[0][1])):
                    raise ValueError('Wrong email or password.')
                token = secrets.token_urlsafe(32)
                sessions[token] = rows[0][0]
                return self.reply({'ok': True}, cookie='session=' + token)

            if self.path == '/api/logout':
                sessions.pop(self.token(), None)
                return self.reply({'ok': True}, cookie='session=; Max-Age=0')

            if self.path == '/api/comment':
                query('INSERT INTO comments (name, email, comment) VALUES (?,?,?)',
                      (field(data, 'name', 100), field(data, 'email'), field(data, 'comment', 2000)))
                return self.reply({'ok': True})

            if self.path == '/api/order':
                name, address = field(data, 'name', 100), field(data, 'address', 500)
                phone, payment = field(data, 'phone', 20), field(data, 'payment', 30)
                if not re.fullmatch(r'(\+92|0)3\d{9}', phone):
                    raise ValueError('Phone must look like 03XXXXXXXXX.')
                if payment not in ('Cash on Delivery', 'Easypaisa', 'JazzCash'):
                    raise ValueError('Choose a payment method.')
                txn = '' if payment == 'Cash on Delivery' else field(data, 'txn', 50)

                cart = data.get('cart') if isinstance(data.get('cart'), dict) else {}
                items, count, subtotal = [], 0, 0
                for key, (title, price) in PRODUCTS.items():
                    qty = min(99, max(0, int(cart.get(key, 0))))
                    if qty:
                        items.append(f'{title} x {qty} = Rs. {price * qty:,}')
                        count += qty
                        subtotal += price * qty
                if not count:
                    raise ValueError('Please choose at least one product.')
                discount = round(subtotal * 0.10) if count >= 5 else 0
                _, order_id = query(
                    'INSERT INTO orders (name, phone, address, payment, txn, items, discount, total) VALUES (?,?,?,?,?,?,?,?)',
                    (name, phone, address, payment, txn, '\n'.join(items), discount, subtotal - discount))
                return self.reply({'ok': True, 'id': order_id, 'items': items,
                                   'discount': discount, 'total': subtotal - discount})

            self.reply({'error': 'Not found'}, 404)
        except (ValueError, TypeError) as error:
            self.reply({'error': str(error)}, 400)


if __name__ == '__main__':
    create_tables()
    print('Website running at http://localhost:8000  (press Ctrl+C to stop)')
    ThreadingHTTPServer(('127.0.0.1', 8000), Handler).serve_forever()