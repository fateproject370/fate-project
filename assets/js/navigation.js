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
