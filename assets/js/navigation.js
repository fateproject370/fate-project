(() => {
  const mobileNavigation = window.matchMedia('(max-width: 900px)');

  document.querySelectorAll('.nav-shell').forEach((shell) => {
    const toggle = shell.querySelector('.nav-toggle');
    const navigation = shell.querySelector('#site-navigation');
    if (!toggle || !navigation) return;

    const close = () => {
      toggle.setAttribute('aria-expanded', 'false');
      navigation.hidden = mobileNavigation.matches;
    };

    const sync = () => {
      if (mobileNavigation.matches) close();
      else {
        toggle.setAttribute('aria-expanded', 'false');
        navigation.hidden = false;
      }
    };

    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!expanded));
      navigation.hidden = expanded;
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        close();
        toggle.focus();
      }
    });

    mobileNavigation.addEventListener('change', sync);
    sync();
  });
})();

/* Site conversion events */
(() => {
  const counter = 114943577;
  const goals = {
    travel: 'travel_partner_click',
    business: 'business_partner_click',
    digital: 'digital_product_click',
    mobile: 'rudar_mobile_click',
    contact: 'contact_email_click'
  };
  const travelHosts = ['tp.st', 'esimpus.ru'];
  const businessHosts = ['bothelp.io', 'marquiz.ru', 'marquiz.revroute.ru', 'timeweb.com', 'timeweb.cloud', 'weeek.net', 'promo.diadoc.ru', 'kontur.ru', 'kontur-ep.ru'];
  const digitalHosts = ['rustore.ru', 't.me', 'dhwnh.com', 'yynbx.com', 'ogsib.com', 'rkdro.com'];
  const matchesHost = (hostname, hosts) =>
    hosts.some((host) => hostname === host || hostname.endsWith('.' + host));

  document.addEventListener('click', (event) => {
    const link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    const raw = link.getAttribute('href') || '';
    let goal;
    if (/^mailto:/i.test(raw)) {
      goal = goals.contact;
    } else {
      let url;
      try { url = new URL(raw, window.location.href); } catch { return; }
      if (!['http:', 'https:'].includes(url.protocol)) return;
      if (url.origin === window.location.origin) {
        if (url.hash.toLowerCase() === '#rudar-mobile') goal = goals.mobile;
      } else if (matchesHost(url.hostname, travelHosts) ||
                 (location.pathname.toLowerCase().includes('travel.html') &&
                   !matchesHost(url.hostname, businessHosts) &&
                   !matchesHost(url.hostname, digitalHosts))) {
        goal = goals.travel;
      } else if (matchesHost(url.hostname, businessHosts)) {
        goal = goals.business;
      } else if (matchesHost(url.hostname, digitalHosts)) {
        goal = goals.digital;
      }
    }
    if (goal && typeof window.ym === 'function') window.ym(counter, 'reachGoal', goal);
  }, { capture: true });
})();
