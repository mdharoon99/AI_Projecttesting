var PRODUCTS = {
    'health':          { name: 'Health and Personal Care Pack', price: 850 },
    'clothing':        { name: 'Clothing Brands Item',          price: 1850 },
    'furniture':       { name: 'Furniture Study Table',         price: 12500 },
    'beauty':          { name: 'Beauty Picks Makeup Set',       price: 2200 },
    'pet-care':        { name: 'Pet Care Pack',                 price: 1200 },
    'toys':            { name: 'New Arrival Toy',               price: 950 },
    'fashion':         { name: 'Fashion Trend Item',            price: 2750 },
    'home-essentials': { name: 'Home Essentials Set',           price: 1600 }
};
var DISCOUNT_QTY = 5;      
var DISCOUNT_RATE = 0.10;  
var PHONE = '923312167059';
var EMAIL = 'mdharoonalam17@gmail.com';

function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
function rs(n) { return 'Rs. ' + n.toLocaleString('en-PK'); }
function $(sel) { return document.querySelector(sel); }
function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

var cart = load('pb_cart', {});

function totals() {
    var qty = 0, sub = 0;
    Object.keys(PRODUCTS).forEach(function (id) {
        var q = cart[id] || 0;
        qty += q;
        sub += q * PRODUCTS[id].price;
    });
    var discount = qty >= DISCOUNT_QTY ? Math.round(sub * DISCOUNT_RATE) : 0;
    return { qty: qty, sub: sub, discount: discount, total: sub - discount };
}

function updateCart() {
    save('pb_cart', cart);
    var t = totals();
    all('.cart-count').forEach(function (el) { el.textContent = t.qty; });
    if ($('#subtotal')) {
        $('#subtotal').textContent = rs(t.sub);
        $('#discount').textContent = '- ' + rs(t.discount);
        $('#total').textContent = rs(t.total);
    }
}

/* Home page: prices and Add to Cart */
all('.box').forEach(function (box) {
    var p = PRODUCTS[box.id];
    if (!p) return;
    box.querySelector('.price').textContent = rs(p.price);
    var btn = box.querySelector('.add-btn');
    btn.addEventListener('click', function () {
        cart[box.id] = (cart[box.id] || 0) + 1;
        updateCart();
        btn.textContent = 'Added ✓';
        setTimeout(function () { btn.textContent = 'Add to Cart'; }, 1000);
    });
});

/* Home page: search */
if ($('.search-input') && $('.shop-section')) {
    var search = function () {
        var word = $('.search-input').value.trim().toLowerCase();
        all('.box').forEach(function (box) {
            box.style.display = box.textContent.toLowerCase().indexOf(word) > -1 ? '' : 'none';
        });
    };
    $('.search-input').addEventListener('input', search);
    $('.search-icon').addEventListener('click', search);
}

/* Order page */
if ($('#order-items')) {
    Object.keys(PRODUCTS).forEach(function (id) {
        var row = document.createElement('tr');
        row.innerHTML = '<td>' + PRODUCTS[id].name + '</td><td>' + rs(PRODUCTS[id].price) +
            '</td><td><input type="number" min="0" max="99" value="' + (cart[id] || 0) +
            '" aria-label="Quantity of ' + PRODUCTS[id].name + '"></td>';
        row.querySelector('input').addEventListener('input', function () {
            cart[id] = Math.min(99, Math.max(0, parseInt(this.value, 10) || 0));
            updateCart();
        });
        $('#order-items').appendChild(row);
    });

    $('#payment').addEventListener('change', function () {
        var wallet = this.value !== 'Cash on Delivery';
        $('#wallet').hidden = !wallet;
        $('#txn').required = wallet;
    });

    $('#order-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var t = totals(), msg = $('#order-msg');
        if (!t.qty) { msg.textContent = 'Please choose at least one product.'; return; }
        var f = this.elements;
        var lines = ['New Order - Pakistan Bazar'];
        Object.keys(PRODUCTS).forEach(function (id) {
            if (cart[id]) lines.push(PRODUCTS[id].name + ' x ' + cart[id] + ' = ' + rs(cart[id] * PRODUCTS[id].price));
        });
        lines.push('Subtotal: ' + rs(t.sub), 'Discount: ' + rs(t.discount), 'Total: ' + rs(t.total),
            'Name: ' + f['name'].value, 'Phone: ' + f['phone'].value, 'Address: ' + f['address'].value,
            'Payment: ' + f['payment'].value);
        if (f['payment'].value !== 'Cash on Delivery') lines.push('Transaction ID: ' + f['txn'].value);
        send(e.submitter, 'New Order', lines.join('\n'), msg);
    });
}

function send(button, subject, text, msg) {
    if (button && button.value === 'email') {
        location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
        msg.textContent = 'Your email app is opening. Press Send there to finish.';
    } else {
        window.open('https://wa.me/' + PHONE + '?text=' + encodeURIComponent(text), '_blank');
        msg.textContent = 'WhatsApp is opening. Press Send there to finish.';
    }
}

/* Contact page: comment */
if ($('#comment-form')) {
    $('#comment-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = this.elements;
        send(e.submitter, 'Website comment',
            'Name: ' + f['name'].value + '\nEmail: ' + f['email'].value + '\nComment: ' + f['comment'].value,
            this.querySelector('.form-msg'));
    });
}

/* Sign up / Login: demo only, saved in this browser */
function hash(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
}
if ($('#signup-form')) {
    $('#signup-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = this.elements, msg = this.querySelector('.form-msg');
        var email = f['email'].value.trim().toLowerCase(), users = load('pb_users', {});
        if (f['password'].value !== f['confirm'].value) { msg.textContent = 'Passwords do not match.'; return; }
        if (users[email]) { msg.textContent = 'This email already has an account.'; return; }
        hash(email + f['password'].value).then(function (h) {
            users[email] = { name: f['name'].value, pass: h };
            if (save('pb_users', users)) location.href = 'login.html';
            else msg.textContent = 'Your browser blocked saving.';
        });
    });
}
if ($('#login-form')) {
    $('#login-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = this.elements, msg = this.querySelector('.form-msg');
        var email = f['email'].value.trim().toLowerCase(), user = load('pb_users', {})[email];
        hash(email + f['password'].value).then(function (h) {
            if (!user || user.pass !== h) { msg.textContent = 'Wrong email or password.'; return; }
            save('pb_user', user.name);
            location.href = 'homepage.html';
        });
    });
}
var userName = load('pb_user', '');
if (userName && $('.nav-account .nav-first')) $('.nav-account .nav-first').textContent = 'Hello, ' + userName;

updateCart();