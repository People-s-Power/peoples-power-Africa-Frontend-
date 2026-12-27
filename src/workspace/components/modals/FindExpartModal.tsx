/* eslint-disable react/react-in-jsx-scope */
import React, { useEffect, useState } from 'react'
import axios from 'axios'
import { useRecoilValue } from 'recoil'
import { UserAtom } from 'atoms/UserAtom'
import PropTypes, { InferProps } from 'prop-types'
import Select from 'react-select'
import CategoryPicker, { CategorySelection, CategoryTags } from 'components/CategoryPicker'
import { ToastContainer, toast } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { socket } from '@/lib/app-socket'
import { ChevronDown } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const FindExpartModalProp = {
  author: PropTypes.shape({ image: PropTypes.string, name: PropTypes.string }).isRequired,
  open: PropTypes.bool.isRequired,
  handelClose: PropTypes.func.isRequired,
  orgs: PropTypes.any,
}

const FindExpartModal = ({
  author, open, handelClose, orgs,
}: InferProps<typeof FindExpartModalProp>): JSX.Element => {
  const [screen, setScreen] = React.useState(1)
  const [country, setCountry] = useState('')
  const [countries, setCountries] = useState([])
  const [cities, setCities] = useState([])
  // Who should receive the message: a category + as many subcategories as you like (shared taxonomy).
  const [selection, setSelection] = React.useState<CategorySelection>({ category: '', subcategories: [] })
  const categoryValue = selection.category
  const subCategoryValue = selection.subcategories[0] || ''
  const [city, setCity] = useState('')
  const user = useRecoilValue(UserAtom)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState<any>(author)
  const [message, setMessage] = React.useState(
    `\nHello [Name], this is ${user?.name ?? active?.name ?? '[Your Name]'}. I'm looking for some assistance with [project or issue]. Given your expertise in [their field], I was hoping you might be available to help or advise. What's the best way to get a few minutes of your time to discuss this?`
  )

  useEffect(() => { setActive(author) }, [author !== null])

  useEffect(() => {
    axios.get(window.location.origin + '/api/getCountries')
      .then((res) => {
        const calculated = res.data.map((c: any) => ({ label: c, value: c }))
        setCountries(calculated)
      })
      .catch((err) => console.log(err))
  }, [])

  useEffect(() => {
    if (country) {
      axios.get(`${window.location.origin}/api/getState?country=${country}`)
        .then((res) => {
          const calculated = res.data.map((s: any) => ({ label: s, value: s }))
          setCities(calculated)
        })
        .catch((err) => console.log(err))
    }
  }, [country])

  const handleSubmit = () => {
    if (screen === 1 && categoryValue) {
      if (!selection.subcategories.length) {
        toast.error('Please tick at least one subcategory, so your message reaches the right people.')
        return
      }
      setScreen(2)
    }
    if (screen === 2 && categoryValue) {
      setLoading(true)
      socket.emit(
        'find_experts',
        {
          category: categoryValue,
          subCategory: subCategoryValue,
          subCategories: selection.subcategories,
          country,
          city,
          userId: (active as any).id || (active as any)._id,
          message,
        },
        (response: any) => {
          toast.success(response)
          handelClose()
          setScreen(1)
          setSelection({ category: '', subcategories: [] })
          setLoading(false)
        }
      )
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!v) handelClose() }}>
        <DialogContent
          className="max-w-lg w-full rounded-xl p-0 gap-0 flex flex-col border-none shadow-2xl"
          style={{ maxHeight: '90vh' }}
          
        >
          <DialogHeader className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
            <DialogTitle>Find An Expert</DialogTitle>
          </DialogHeader>

          <div className="overflow-y-auto flex-1 px-4 py-4" style={{ minHeight: 0 }}>
            {/* Author switcher */}
            {orgs !== null && (
              <div className="p-2 w-full rounded-md mb-3">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <div className="flex items-center gap-2 cursor-pointer">
                      <img src={(active as any)?.image} className="w-10 h-10 rounded-full" alt="" />
                      <div className="text-sm my-auto">{(active as any)?.name}</div>
                      <ChevronDown className="w-4 h-4 text-yellow-500 my-auto" />
                    </div>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56 z-[99999]">
                    <DropdownMenuItem
                      onClick={() => setActive(author)}
                      className="flex items-center gap-3 p-2 cursor-pointer"
                    >
                      <img src={(author as any)?.image} className="w-8 h-8 rounded-full" alt="" />
                      <span className="text-sm">{(author as any)?.name}</span>
                    </DropdownMenuItem>
                    {orgs?.map((org: any, index: number) => (
                      <DropdownMenuItem
                        key={index}
                        onClick={() => setActive(org)}
                        className="flex items-center gap-3 p-2 cursor-pointer"
                      >
                        <img src={org?.image} className="w-8 h-8 rounded-full" alt="" />
                        <span className="text-sm">{org?.name}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            {screen === 1 ? (
              <div>
                <div className="min-h-[24rem]">
                  <div className="mb-4">
                    <CategoryPicker
                      id="ws-find-expert"
                      value={selection}
                      onChange={setSelection}
                      kind="recipient"
                      categoryLabel="Who should receive your message?"
                      categoryPlaceholder="Click to choose: NGO, lawyer, expert or candidate"
                      subcategoryPlaceholder="Click to tick one or more"
                      required
                      compact
                    />
                  </div>
                  <Select
                    className="mb-4"
                    classNamePrefix="select"
                    placeholder="Select Country of Service Provider"
                    isClearable
                    isSearchable
                    name="color"
                    onChange={(val: any) => setCountry(val.value)}
                    options={countries}
                  />
                  <Select
                    className="mb-4"
                    classNamePrefix="select"
                    placeholder="Select City"
                    isClearable
                    isSearchable
                    name="color"
                    onChange={(val: any) => setCity(val.value)}
                    options={cities}
                  />
                  <textarea
                    onChange={(e) => setMessage(e.target.value)}
                    value={message}
                    className="w-full h-32 border border-white bg-gray-100 text-sm"
                    placeholder="Start your complaint..."
                  />
                  <p className="font-bold">
                    Example: For the past 3 weeks I have been very down with sickness with symptoms like voting,
                    headache, fever and fatigue. Please I need your expert advice.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-6">
                  <CategoryTags category={categoryValue} subcategories={selection.subcategories} max={12} />
                </div>
                <div>{message}</div>
              </div>
            )}
          </div>

          <DialogFooter className="px-4 py-3 border-t border-gray-200 flex-shrink-0">
            <button
              onClick={handleSubmit}
              className="p-1 bg-warning text-white rounded-sm"
            >
              {screen === 1 ? 'Next' : loading ? 'Loading...' : 'Send Message'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ToastContainer />
    </>
  )
}

export default FindExpartModal
