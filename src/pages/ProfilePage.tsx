import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { normalizeIndianMobile } from '../utils/mobile'
import { LoadingButton } from '../components/LoadingButton'

export function ProfilePage() {
  const { user, accessAllowed, profileComplete, refreshAccess } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    fullName: '', mobileNumber: '', deliveryAddress: '', deliveryAddressLink: '', city: '', state: '',
    postalCode: '', deliveryContactNumber: '', dietaryRestrictions: '', allergies: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return
    Promise.all([
      supabase.from('profiles').select('full_name,mobile_number').eq('id', user.id).single(),
      supabase.from('participant_details').select('*').eq('user_id', user.id).maybeSingle(),
    ]).then(([profile, details]) => {
      setForm({
        fullName: profile.data?.full_name ?? '',
        mobileNumber: profile.data?.mobile_number ?? '',
        deliveryAddress: details.data?.delivery_address ?? '',
        deliveryAddressLink: details.data?.delivery_address_link ?? '',
        city: details.data?.city ?? '',
        state: details.data?.state ?? '',
        postalCode: details.data?.postal_code ?? '',
        deliveryContactNumber: details.data?.delivery_contact_number ?? '',
        dietaryRestrictions: details.data?.dietary_restrictions ?? '',
        allergies: details.data?.allergies ?? '',
      })
    })
  }, [user])

  function setField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!supabase || !user) return

    const mobileNumber = normalizeIndianMobile(form.mobileNumber)
    const deliveryAddress = form.deliveryAddress.trim()
    const deliveryAddressLink = form.deliveryAddressLink.trim()
    const contactInput = form.deliveryContactNumber.trim()
    const deliveryContactNumber = contactInput
      ? normalizeIndianMobile(contactInput)
      : null
    if (!mobileNumber) {
      setError('Enter a valid Indian mobile number.')
      return
    }
    if (contactInput && !deliveryContactNumber) {
      setError('Enter a valid Indian delivery contact number.')
      return
    }
    if (!deliveryAddress && !deliveryAddressLink) {
      setError('Enter a delivery address or add a delivery link.')
      return
    }
    if (!deliveryAddressLink) {
      if (!form.city.trim() || !form.state.trim()) {
        setError('Enter a city and state when using a written delivery address.')
        return
      }
      if (!/^[1-9][0-9]{5}$/.test(form.postalCode.trim())) {
        setError('Enter a valid 6-digit PIN code when using a written delivery address.')
        return
      }
      if (!deliveryContactNumber) {
        setError('Enter a delivery contact number when using a written delivery address.')
        return
      }
    } else if (form.postalCode.trim() && !/^[1-9][0-9]{5}$/.test(form.postalCode.trim())) {
      setError('Enter a valid 6-digit PIN code or leave it blank.')
      return
    }
    if (deliveryAddressLink) {
      try {
        if (new URL(deliveryAddressLink).protocol !== 'https:') {
          setError('The delivery link must use HTTPS.')
          return
        }
      } catch {
        setError('Enter a valid HTTPS delivery link.')
        return
      }
      if (deliveryAddressLink.length > 2048) {
        setError('The delivery link must be 2048 characters or fewer.')
        return
      }
    }

    setSaving(true)
    try {
      const [profileResult, detailsResult] = await Promise.all([
        supabase.from('profiles').update({
          full_name: form.fullName.trim(),
          mobile_number: mobileNumber,
        }).eq('id', user.id),
        supabase.from('participant_details').update({
          delivery_address: deliveryAddress,
          delivery_address_link: deliveryAddressLink || null,
          city: form.city.trim(),
          state: form.state.trim(),
          postal_code: form.postalCode.trim(),
          delivery_contact_number: deliveryContactNumber ?? '',
          dietary_restrictions: form.dietaryRestrictions.trim(),
          allergies: form.allergies.trim(),
        }).eq('user_id', user.id),
      ])

      if (profileResult.error || detailsResult.error) {
        setError(profileResult.error?.message ?? detailsResult.error?.message ?? 'Could not save profile')
        return
      }
      await refreshAccess()
      navigate('/', { replace: true })
    } catch {
      setError('Could not save your profile. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="container py-4 py-md-5">
      <div className="row justify-content-center">
        <div className="col-12 col-lg-9">
          <div className="card border-0 shadow-sm rounded-4">
            <div className="card-body p-4 p-md-5">
              <h1 className="h3 mb-4">My profile</h1>
              {!profileComplete && (
                <div className="alert alert-info" role="status">
                  {accessAllowed
                    ? 'Complete the required delivery details below to unlock your participant dashboard.'
                    : 'Complete your delivery details now. Once saved, you will see the countdown and game instructions while participant access is closed.'}
                </div>
              )}
              {error && <div className="alert alert-danger">{error}</div>}
              <form onSubmit={submit}>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label">Full name</label>
                    <input className="form-control" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} required />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">Mobile number</label>
                    <input className="form-control" type="tel" value={form.mobileNumber} onChange={(e) => setField('mobileNumber', e.target.value)} required />
                  </div>
                  <div className="col-12">
                    <label className="form-label">Typed delivery address (optional if you add a link)</label>
                    <textarea
                      className="form-control"
                      rows={3}
                      value={form.deliveryAddress}
                      onChange={(e) => setField('deliveryAddress', e.target.value)}
                      required={!form.deliveryAddressLink.trim()}
                    />
                  </div>
                  <div className="col-12">
                    <label className="form-label" htmlFor="deliveryAddressLink">
                      Delivery link (optional if you enter an address)
                    </label>
                    <input
                      id="deliveryAddressLink"
                      className="form-control"
                      type="url"
                      maxLength={2048}
                      value={form.deliveryAddressLink}
                      onChange={(e) => setField('deliveryAddressLink', e.target.value)}
                      placeholder="https://..."
                      required={!form.deliveryAddress.trim()}
                    />
                    <div className="form-text">
                      Enter either a written address or an HTTPS delivery link. With a delivery link, city, state, PIN code, and delivery contact are optional. Without a link, fill them in. One-time links may expire after 24 hours.
                    </div>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label">City</label>
                    <input className="form-control" value={form.city} onChange={(e) => setField('city', e.target.value)} required={!form.deliveryAddressLink.trim()} />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label">State</label>
                    <input className="form-control" value={form.state} onChange={(e) => setField('state', e.target.value)} required={!form.deliveryAddressLink.trim()} />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label">PIN code</label>
                    <input className="form-control" inputMode="numeric" value={form.postalCode} onChange={(e) => setField('postalCode', e.target.value)} required={!form.deliveryAddressLink.trim()} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">Delivery contact number</label>
                    <input className="form-control" type="tel" value={form.deliveryContactNumber} onChange={(e) => setField('deliveryContactNumber', e.target.value)} required={!form.deliveryAddressLink.trim()} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">Dietary restrictions</label>
                    <input className="form-control" value={form.dietaryRestrictions} onChange={(e) => setField('dietaryRestrictions', e.target.value)} />
                  </div>
                  <div className="col-12">
                    <label className="form-label">Food allergies</label>
                    <input className="form-control" value={form.allergies} onChange={(e) => setField('allergies', e.target.value)} />
                  </div>
                </div>
                <LoadingButton
                  className="btn btn-primary mt-4"
                  type="submit"
                  busy={saving}
                  busyLabel="Saving your details..."
                >
                  Save profile
                </LoadingButton>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
