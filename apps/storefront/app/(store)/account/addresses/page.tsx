import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { currentCustomer } from '@/lib/auth';
import { isBlank } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[addresses].liquid. New → POST /account/addresses, edit →
 * POST /account/addresses/<id>. The Delete link keeps the Haravan href
 * (?_method=delete); the script turns the click into a POST to that URL, as
 * Haravan's own customer-address JS did, since a GET must not delete.
 */
export async function generateMetadata() {
  return pageMetadata('Addresses');
}

const SCRIPT = `
  (function () {
    'use strict';
    var root = document.querySelector('[data-addresses]');
    if (!root) return;

    var newForm = root.querySelector('[data-address-form-new]');
    var newBtn = root.querySelector('[data-address-new]');
    if (newBtn && newForm) {
      newBtn.addEventListener('click', function () { newForm.hidden = !newForm.hidden; });
    }

    root.querySelectorAll('[data-address-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-address-edit');
        var form = root.querySelector('[data-address-form="' + id + '"]');
        if (form) form.hidden = !form.hidden;
      });
    });

    root.querySelectorAll('[data-address-cancel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var box = btn.closest('[data-address-form], [data-address-form-new]');
        if (box) box.hidden = true;
      });
    });

    root.querySelectorAll('[data-confirm-delete]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        if (!window.confirm('Delete this address?')) return;
        var form = document.createElement('form');
        form.method = 'post';
        form.action = link.getAttribute('href');
        var method = document.createElement('input');
        method.type = 'hidden';
        method.name = '_method';
        method.value = 'delete';
        form.appendChild(method);
        document.body.appendChild(form);
        form.submit();
      });
    });
  })();
`;

export default async function AddressesPage() {
  const customer = await currentCustomer();
  if (!customer) redirect('/account/login');

  return (
    <>
      <section className="page-container section-pad" data-addresses="">
        <div className="account-head">
          <div>
            <h1 className="section-title">Addresses</h1>
            <p className="account-sub">{customer.name}</p>
          </div>
          <a className="btn btn--secondary" href="/account">Back to account</a>
        </div>

        <button type="button" className="btn btn--primary" data-address-new="">Add a new address</button>

        <div className="account-card" data-address-form-new="" hidden style={{ marginTop: '1.25rem' }}>
          <h2 className="account-h2" style={{ marginTop: 0 }}>New address</h2>
          <LiquidForm type="customer_address" id="address_form_new">
            <div className="field-row">
              <div className="field">
                <label htmlFor="NewFirstName">First name</label>
                <input className="input" type="text" name="address[first_name]" id="NewFirstName" autoComplete="given-name" />
              </div>
              <div className="field">
                <label htmlFor="NewLastName">Last name</label>
                <input className="input" type="text" name="address[last_name]" id="NewLastName" autoComplete="family-name" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="NewAddress1">Address</label>
              <input className="input" type="text" name="address[address1]" id="NewAddress1" autoComplete="address-line1" />
            </div>
            <div className="field">
              <label htmlFor="NewAddress2">Apartment, building, etc.</label>
              <input className="input" type="text" name="address[address2]" id="NewAddress2" autoComplete="address-line2" />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="NewCity">City</label>
                <input className="input" type="text" name="address[city]" id="NewCity" autoComplete="address-level2" />
              </div>
              <div className="field">
                <label htmlFor="NewProvince">Province</label>
                <input className="input" type="text" name="address[province]" id="NewProvince" autoComplete="address-level1" />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="NewZip">Postal code</label>
                <input className="input" type="text" name="address[zip]" id="NewZip" autoComplete="postal-code" />
              </div>
              <div className="field">
                <label htmlFor="NewPhone">Phone</label>
                <input className="input" type="tel" name="address[phone]" id="NewPhone" autoComplete="tel" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="NewCountry">Country</label>
              <input className="input" type="text" name="address[country]" id="NewCountry" defaultValue="Vietnam" autoComplete="country-name" />
            </div>
            <div className="account-card__actions">
              <button type="submit" className="btn btn--primary">Save address</button>
              <button type="button" className="btn btn--secondary" data-address-cancel="">Cancel</button>
            </div>
          </LiquidForm>
        </div>

        <h2 className="account-h2">Saved addresses</h2>
        {customer.addresses.length > 0 ? (
          customer.addresses.map((address) => {
            const id = address.id;
            return (
              <div className="account-card" key={id}>
                {id === customer.default_address?.id ? <span className="badge badge--new">Default</span> : null}
                <p className="account-address" style={{ marginTop: '.5rem' }}>
                  {`${address.first_name ?? ''} ${address.last_name ?? ''}`}
                  <br />
                  {`${address.address1}${!isBlank(address.address2) ? `, ${address.address2}` : ''}`}
                  <br />
                  {`${address.city}${!isBlank(address.province) ? `, ${address.province}` : ''}${!isBlank(address.zip) ? ` ${address.zip}` : ''}`}
                  <br />
                  {address.country}
                  {!isBlank(address.phone) ? (
                    <>
                      <br />
                      {address.phone}
                    </>
                  ) : null}
                </p>
                <div className="account-card__actions">
                  <button type="button" className="btn btn--secondary" data-address-edit={id}>Edit</button>
                  <a className="btn btn--secondary" href={`/account/addresses/${id}?_method=delete`} data-confirm-delete="">Delete</a>
                </div>

                <div data-address-form={id} hidden style={{ marginTop: '1rem' }}>
                  <LiquidForm type="customer_address" action={`/account/addresses/${id}`} id={`address_form_${id}`}>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor={`FirstName-${id}`}>First name</label>
                        <input className="input" type="text" name="address[first_name]" id={`FirstName-${id}`} defaultValue={address.first_name ?? ''} />
                      </div>
                      <div className="field">
                        <label htmlFor={`LastName-${id}`}>Last name</label>
                        <input className="input" type="text" name="address[last_name]" id={`LastName-${id}`} defaultValue={address.last_name ?? ''} />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`Address1-${id}`}>Address</label>
                      <input className="input" type="text" name="address[address1]" id={`Address1-${id}`} defaultValue={address.address1 ?? ''} />
                    </div>
                    <div className="field">
                      <label htmlFor={`Address2-${id}`}>Apartment, building, etc.</label>
                      <input className="input" type="text" name="address[address2]" id={`Address2-${id}`} defaultValue={address.address2 ?? ''} />
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor={`City-${id}`}>City</label>
                        <input className="input" type="text" name="address[city]" id={`City-${id}`} defaultValue={address.city ?? ''} />
                      </div>
                      <div className="field">
                        <label htmlFor={`Province-${id}`}>Province</label>
                        <input className="input" type="text" name="address[province]" id={`Province-${id}`} defaultValue={address.province ?? ''} />
                      </div>
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor={`Zip-${id}`}>Postal code</label>
                        <input className="input" type="text" name="address[zip]" id={`Zip-${id}`} defaultValue={address.zip ?? ''} />
                      </div>
                      <div className="field">
                        <label htmlFor={`Phone-${id}`}>Phone</label>
                        <input className="input" type="tel" name="address[phone]" id={`Phone-${id}`} defaultValue={address.phone ?? ''} />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`Country-${id}`}>Country</label>
                      <input className="input" type="text" name="address[country]" id={`Country-${id}`} defaultValue={address.country ?? ''} />
                    </div>
                    <div className="account-card__actions">
                      <button type="submit" className="btn btn--primary">Update address</button>
                      <button type="button" className="btn btn--secondary" data-address-cancel="">Cancel</button>
                    </div>
                  </LiquidForm>
                </div>
              </div>
            );
          })
        ) : (
          <p className="account-empty">You haven’t saved any addresses yet.</p>
        )}
      </section>

      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
