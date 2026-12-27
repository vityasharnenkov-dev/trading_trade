package main

import (
	"encoding/binary"
	"errors"
)

var errLZMA = errors.New("пошкоджений архів")

type rangeDec struct {
	in        []byte
	pos       int
	rng, code uint32
}

func (r *rangeDec) next() uint32 {
	r.pos++
	if r.pos > len(r.in) {
		if r.pos > len(r.in)+16 {
			panic(errLZMA)
		}
		return 0
	}
	return uint32(r.in[r.pos-1])
}
func (r *rangeDec) norm() {
	if r.rng < 1<<24 {
		r.rng <<= 8
		r.code = r.code<<8 | r.next()
	}
}
func (r *rangeDec) bit(p *uint16) int {
	b := (r.rng >> 11) * uint32(*p)
	if r.code < b {
		r.rng = b
		*p += (2048 - *p) >> 5
		r.norm()
		return 0
	}
	r.rng -= b
	r.code -= b
	*p -= *p >> 5
	r.norm()
	return 1
}
func (r *rangeDec) direct(n int) int {
	v := 0
	for ; n > 0; n-- {
		r.rng >>= 1
		v <<= 1
		if r.code >= r.rng {
			r.code -= r.rng
			v |= 1
		}
		r.norm()
	}
	return v
}
func (r *rangeDec) tree(p []uint16, bits int) int {
	m := 1
	for i := 0; i < bits; i++ {
		m = m<<1 | r.bit(&p[m])
	}
	return m - 1<<bits
}
func (r *rangeDec) reverse(p []uint16, bits int) int {
	m, v := 1, 0
	for i := 0; i < bits; i++ {
		b := r.bit(&p[m])
		m = m<<1 | b
		v |= b << i
	}
	return v
}

func probs(n int) []uint16 {
	p := make([]uint16, n)
	for i := range p {
		p[i] = 1024
	}
	return p
}

type lenDec struct{ choice, low, mid, high []uint16 }

func newLen() lenDec { return lenDec{probs(2), probs(16 * 8), probs(16 * 8), probs(256)} }
func (l lenDec) read(r *rangeDec, ps int) int {
	if r.bit(&l.choice[0]) == 0 {
		return r.tree(l.low[ps*8:ps*8+8], 3)
	}
	if r.bit(&l.choice[1]) == 0 {
		return 8 + r.tree(l.mid[ps*8:ps*8+8], 3)
	}
	return 16 + r.tree(l.high, 8)
}

// unlzma розпаковує формат LZMA-alone, у якому зберігає свічки архів Dukascopy.
func unlzma(in []byte) (out []byte, err error) {
	defer func() {
		if e := recover(); e != nil {
			out, err = nil, errLZMA
		}
	}()
	if len(in) < 18 || in[0] >= 225 {
		return nil, errLZMA
	}
	d := int(in[0])
	lc, lp, pb := d%9, d/9%5, d/45
	size := binary.LittleEndian.Uint64(in[5:13])
	known := size != ^uint64(0)
	if known && size > 64<<20 {
		return nil, errLZMA
	}
	r := &rangeDec{in: in, pos: 14, rng: ^uint32(0)}
	for i := 0; i < 4; i++ {
		r.code = r.code<<8 | r.next()
	}
	lit := probs(0x300 << (lc + lp))
	isMatch, isRep0Long := probs(12*16), probs(12*16)
	isRep, isG0, isG1, isG2 := probs(12), probs(12), probs(12), probs(12)
	slot, special, align := probs(4*64), probs(128), probs(16)
	ln, rep := newLen(), newLen()
	state, r0, r1, r2, r3 := 0, 0, 0, 0, 0
	for !known || uint64(len(out)) < size {
		if len(out) > 64<<20 {
			return nil, errLZMA
		}
		ps := len(out) & (1<<pb - 1)
		if r.bit(&isMatch[state*16+ps]) == 0 {
			prev := 0
			if len(out) > 0 {
				prev = int(out[len(out)-1])
			}
			p := lit[0x300*((len(out)&(1<<lp-1))<<lc+prev>>(8-lc)):]
			s := 1
			if state >= 7 {
				m := int(out[len(out)-r0-1])
				for s < 0x100 {
					mb := m >> 7 & 1
					m <<= 1
					b := r.bit(&p[(1+mb)<<8+s])
					s = s<<1 | b
					if mb != b {
						break
					}
				}
			}
			for s < 0x100 {
				s = s<<1 | r.bit(&p[s])
			}
			out = append(out, byte(s))
			if state < 4 {
				state = 0
			} else if state < 10 {
				state -= 3
			} else {
				state -= 6
			}
			continue
		}
		n := 0
		if r.bit(&isRep[state]) == 0 {
			r3, r2, r1 = r2, r1, r0
			n = ln.read(r, ps)
			if state < 7 {
				state = 7
			} else {
				state = 10
			}
			sl := r.tree(slot[min(n, 3)*64:min(n, 3)*64+64], 6)
			r0 = sl
			if sl >= 4 {
				db := sl>>1 - 1
				r0 = (2 | sl&1) << db
				if sl < 14 {
					r0 += r.reverse(special[r0-sl:], db)
				} else {
					r0 += r.direct(db-4)<<4 + r.reverse(align, 4)
				}
			}
			if r0 == 0xFFFFFFFF {
				break
			}
		} else {
			if r.bit(&isG0[state]) == 0 {
				if r.bit(&isRep0Long[state*16+ps]) == 0 {
					if state < 7 {
						state = 9
					} else {
						state = 11
					}
					out = append(out, out[len(out)-r0-1])
					continue
				}
			} else if r.bit(&isG1[state]) == 0 {
				r0, r1 = r1, r0
			} else if r.bit(&isG2[state]) == 0 {
				r0, r1, r2 = r2, r0, r1
			} else {
				r0, r1, r2, r3 = r3, r0, r1, r2
			}
			n = rep.read(r, ps)
			if state < 7 {
				state = 8
			} else {
				state = 11
			}
		}
		if r0 >= len(out) {
			return nil, errLZMA
		}
		for i := 0; i < n+2; i++ {
			out = append(out, out[len(out)-r0-1])
		}
	}
	return out, nil
}
